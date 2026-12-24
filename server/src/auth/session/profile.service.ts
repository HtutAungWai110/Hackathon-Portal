import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toPublicUser } from './public-user.js';
import type { PublicUser } from './public-user.js';

const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 100;

/**
 * The signed in account's own editable details. The id always comes from the
 * JWT guard, never from the request body, so an account can only change its
 * own row.
 */
@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async updateName(userId: string, name: string): Promise<PublicUser> {
    const trimmed = name.trim();
    if (trimmed.length < MIN_NAME_LENGTH) {
      throw new BadRequestException(
        'Use at least 2 characters for your name.',
      );
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
      throw new BadRequestException(
        `Use ${MAX_NAME_LENGTH} characters or fewer for your name.`,
      );
    }

    const record = await this.prisma.user.update({
      where: { id: userId },
      data: { name: trimmed },
    });
    return toPublicUser(record);
  }

  async updateAvatar(userId: string, image: string): Promise<PublicUser> {
    const record = await this.prisma.user.update({
      where: { id: userId },
      data: { image },
    });
    return toPublicUser(record);
  }
}
