import type { ConfigService } from '@nestjs/config';

const DEFAULT_CLIENT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5137',
];

function parseOrigins(configured: string | undefined): string[] {
  if (configured === undefined) {
    return DEFAULT_CLIENT_ORIGINS;
  }
  const origins = configured
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : DEFAULT_CLIENT_ORIGINS;
}

/**
 * The browser origins allowed to talk to this API, for both HTTP and the
 * websocket. Both read one function: a new origin has to land here to work
 * anywhere, and editing two copies is how it silently half-works.
 */
export function clientOrigins(): string[] {
  return parseOrigins(process.env.CLIENT_URL);
}

/**
 * The same list for code inside the app, which reads settings through
 * `ConfigService` instead of `process.env`.
 */
export function clientOriginsFrom(config: ConfigService): string[] {
  return parseOrigins(config.get<string>('CLIENT_URL'));
}

/**
 * The SPA's canonical address: the first configured origin. Links that leave
 * the process (mail, for one) have to be absolute, so they start here.
 */
export function clientOriginFrom(config: ConfigService): string {
  return clientOriginsFrom(config)[0];
}
