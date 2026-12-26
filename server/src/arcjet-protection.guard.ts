import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ARCJET, fixedWindow, type ArcjetNest } from '@arcjet/nest';
import { isSpoofedBot } from '@arcjet/inspect';
import { ConfigService } from '@nestjs/config';

/**
 * Metadata key for per-route Arcjet rate limits. A route marked with
 * `WithArcjetRouteRateLimit` gets its own rate-limit rule applied on top of
 * the global rules, so chat messages can have a tighter or looser limit than
 * the general 100 requests per minute.
 */
export const ARCJET_ROUTE_RATE_LIMIT = Symbol('arcjet:route:rate-limit');

/**
 * Give a single handler its own fixed-window rate limit (window + max), using
 * the global Arcjet mode (LIVE/DRY_RUN). Useful for exceptions such as chat
 * message sending.
 */
export function WithArcjetRouteRateLimit(window: string, max: number) {
  return SetMetadata(ARCJET_ROUTE_RATE_LIMIT, { window, max });
}

@Injectable()
export class ArcjetProtectionGuard implements CanActivate {
  private readonly logger = new Logger(ArcjetProtectionGuard.name);

  constructor(
    @Inject(ARCJET) private readonly arcjet: ArcjetNest,
    private readonly config: ConfigService,
  ) {}

  private arcjetMode(): 'LIVE' | 'DRY_RUN' {
    return this.config.get<string>('ARCJET_MODE') === 'DRY_RUN'
      ? 'DRY_RUN'
      : 'LIVE';
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    let aj = this.arcjet;

    // A handler-specific rate limit augments the global rules for this route.
    const handler =
      typeof context.getHandler === 'function'
        ? context.getHandler()
        : undefined;
    const routeTarget =
      handler ??
      (typeof context.getClass === 'function'
        ? context.getClass()
        : undefined);
    const routeLimit =
      routeTarget !== undefined
        ? Reflect.getMetadata(ARCJET_ROUTE_RATE_LIMIT, routeTarget)
        : undefined;
    if (routeLimit) {
      aj = aj.withRule(
        fixedWindow({
          mode: this.arcjetMode(),
          ...routeLimit,
        }),
      );
    }

    const decision = await aj.protect(request);

    // Arcjet never throws: on failure it returns an ERROR decision. Fail open.
    if (decision.isErrored()) {
      this.logger.warn(`Arcjet failed open: ${decision.reason.message}`);
      return true;
    }

    if (decision.isDenied()) {
      if (decision.reason.isRateLimit()) {
        // A JSON body with a stable code, so callers can tell this apart
        // from Better Auth's own 429 on the credential endpoints.
        const response = context.switchToHttp().getResponse<Response>();
        response.setHeader('Retry-After', '60');
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            code: 'ARCJET_RATE_LIMIT',
            message: 'Too many requests',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      if (decision.reason.isBot()) {
        throw new ForbiddenException('Automated traffic is not allowed');
      }

      throw new ForbiddenException();
    }

    // Requests from hosting or proxied IPs are often automated.
    if (decision.ip.isHosting()) {
      throw new ForbiddenException();
    }

    // Trusted crawlers are verified by IP. A failed check means spoofing.
    if (decision.results.some(isSpoofedBot)) {
      throw new ForbiddenException();
    }

    return true;
  }
}
