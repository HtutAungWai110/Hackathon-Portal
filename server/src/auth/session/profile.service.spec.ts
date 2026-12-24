import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProfileService } from './profile.service.js';

function userRecord(name: string) {
  return {
    id: 'user_1',
    name,
    email: 'ada@example.com',
    emailVerified: true,
    image: null,
    role: 'participant',
    banned: false,
    banExpires: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
  };
}

describe('ProfileService', () => {
  let service: ProfileService;
  let prisma: { user: { update: ReturnType<typeof vi.fn> } };

  beforeEach(async () => {
    prisma = { user: { update: vi.fn() } };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProfileService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(ProfileService);
  });

  it('trims the new name and updates only the signed in account', async () => {
    prisma.user.update.mockResolvedValue(userRecord('Grace Hopper'));

    await expect(
      service.updateName('user_1', '  Grace Hopper  '),
    ).resolves.toMatchObject({ id: 'user_1', name: 'Grace Hopper' });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: { name: 'Grace Hopper' },
    });
  });

  it('rejects a name that is blank after trimming', async () => {
    await expect(service.updateName('user_1', '   ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('rejects a name that is longer than 100 characters', async () => {
    await expect(
      service.updateName('user_1', 'a'.repeat(101)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('records the avatar URL on the signed in account only', async () => {
    prisma.user.update.mockResolvedValue({
      ...userRecord('Ada Lovelace'),
      image: '/bucket/avatar/me.png',
    });

    await expect(
      service.updateAvatar('user_1', '/bucket/avatar/me.png'),
    ).resolves.toMatchObject({ id: 'user_1', image: '/bucket/avatar/me.png' });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: { image: '/bucket/avatar/me.png' },
    });
  });
});
