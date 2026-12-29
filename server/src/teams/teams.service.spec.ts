import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { ChatService } from '../chat/chat.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TeamsService } from './teams.service.js';

type PrismaMock = {
  hackathonEvent: {
    findFirst: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
  };
  participant: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  team: {
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
  };
  teamMember: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

const TEAM_ROW = {
  id: 'team_1',
  eventId: 'event_1',
  name: 'Night Owls',
  title: 'Transit planner',
  additionalMessage: 'We are building a community transit planner.',
  createdAt: new Date('2026-12-24T10:00:00.000Z'),
  updatedAt: new Date('2026-12-24T10:00:00.000Z'),
  createdBy: { id: 'user_1', name: 'Avery Jumps', image: '/bucket/avatar/avery.png' },
  chatChannel: null,
  members: [
    { user: { id: 'user_2', name: 'Riley Chen', image: null } },
  ],
};

describe('TeamsService', () => {
  let service: TeamsService;
  let prisma: PrismaMock;
  let notify: ReturnType<typeof vi.fn>;
  let notifyMemberAddedToChannel: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    notify = vi.fn().mockResolvedValue(undefined);
    notifyMemberAddedToChannel = vi.fn().mockResolvedValue(undefined);
    prisma = {
      hackathonEvent: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
      },
      participant: {
        findUnique: vi.fn(),
      },
      team: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        findUniqueOrThrow: vi.fn(),
      },
      teamMember: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(async (callback: (tx: PrismaMock) => unknown) =>
        callback(prisma),
      ),
    };

    const module = await Test.createTestingModule({
      providers: [
        TeamsService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { notify } },
        {
          provide: ChatService,
          useValue: { notifyMemberAddedToChannel },
        },
      ],
    }).compile();

    service = module.get<TeamsService>(TeamsService);
  });

  describe('list', () => {
    it('returns public teams with their leader and approved members', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue({ id: 'event_1' });
      prisma.team.findMany.mockResolvedValue([TEAM_ROW]);

      await expect(service.list('event_1')).resolves.toEqual([
        {
          id: 'team_1',
          eventId: 'event_1',
          name: 'Night Owls',
          title: 'Transit planner',
          additionalMessage: 'We are building a community transit planner.',
          createdAt: TEAM_ROW.createdAt,
          updatedAt: TEAM_ROW.updatedAt,
          leader: TEAM_ROW.createdBy,
          members: [{ id: 'user_2', name: 'Riley Chen', image: null }],
          chatChannelId: null,
        },
      ]);
      expect(prisma.team.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { eventId: 'event_1' },
        }),
      );
    });

    it('answers 404 for a draft or unknown event', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue(null);

      await expect(service.list('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.team.findMany).not.toHaveBeenCalled();
    });

    it('exposes the team chat channel id once the leader creates it', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue({ id: 'event_1' });
      prisma.team.findMany.mockResolvedValue([
        { ...TEAM_ROW, chatChannel: { id: 'chat_1' } },
      ]);

      await expect(service.list('event_1')).resolves.toEqual([
        expect.objectContaining({ chatChannelId: 'chat_1' }),
      ]);
    });
  });

  describe('mine', () => {
    it('answers no team when the caller has none', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue({ id: 'event_1' });
      prisma.teamMember.findUnique.mockResolvedValue(null);

      await expect(service.mine('event_1', 'user_1')).resolves.toEqual({
        team: null,
        pending: null,
      });
    });

    it('reports a pending request without exposing the team as active', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue({ id: 'event_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'MEMBER',
        status: 'PENDING',
        createdAt: new Date('2026-12-24T11:00:00.000Z'),
        team: TEAM_ROW,
      });

      await expect(service.mine('event_1', 'user_1')).resolves.toEqual({
        team: null,
        pending: {
          teamId: 'team_1',
          teamName: 'Night Owls',
          requestedAt: new Date('2026-12-24T11:00:00.000Z'),
        },
      });
      expect(prisma.teamMember.findMany).not.toHaveBeenCalled();
    });

    it('includes pending requests when the caller leads the team', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue({ id: 'event_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'LEADER',
        status: 'APPROVED',
        createdAt: new Date('2026-12-24T10:00:00.000Z'),
        team: TEAM_ROW,
      });
      prisma.teamMember.findMany.mockResolvedValue([
        {
          id: 'member_3',
          createdAt: new Date('2026-12-24T12:00:00.000Z'),
          user: { id: 'user_3', name: 'Jordan Lee', image: null },
        },
      ]);

      const result = await service.mine('event_1', 'user_1');

      expect(result.team?.pendingRequests).toEqual([
        {
          id: 'member_3',
          userId: 'user_3',
          name: 'Jordan Lee',
          image: null,
          requestedAt: new Date('2026-12-24T12:00:00.000Z'),
        },
      ]);
    });

    it('does not query pending requests for a non-leader member', async () => {
      prisma.hackathonEvent.findFirst.mockResolvedValue({ id: 'event_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'MEMBER',
        status: 'APPROVED',
        createdAt: new Date('2026-12-24T10:00:00.000Z'),
        team: TEAM_ROW,
      });

      const result = await service.mine('event_1', 'user_2');

      expect(result.team?.pendingRequests).toEqual([]);
      expect(prisma.teamMember.findMany).not.toHaveBeenCalled();
    });
  });

  describe('listMine', () => {
    it('returns approved team summaries across public and finished events', async () => {
      prisma.teamMember.findMany.mockResolvedValue([
        {
          role: 'LEADER',
          team: {
            id: 'team_1',
            eventId: 'event_1',
            name: 'Night Owls',
            title: 'Transit planner',
            chatChannel: { id: 'chat_1' },
            event: { title: 'NexusForge 2026', status: 'PUBLISHED' },
          },
        },
        {
          role: 'MEMBER',
          team: {
            id: 'team_2',
            eventId: 'event_2',
            name: 'Second Wind',
            title: 'Solar tracker',
            chatChannel: null,
            event: { title: 'Winter Build', status: 'COMPLETED' },
          },
        },
      ]);

      await expect(service.listMine('user_1')).resolves.toEqual([
        {
          id: 'team_1',
          eventId: 'event_1',
          eventTitle: 'NexusForge 2026',
          eventStatus: 'PUBLISHED',
          name: 'Night Owls',
          title: 'Transit planner',
          role: 'LEADER',
          chatChannelId: 'chat_1',
        },
        {
          id: 'team_2',
          eventId: 'event_2',
          eventTitle: 'Winter Build',
          eventStatus: 'COMPLETED',
          name: 'Second Wind',
          title: 'Solar tracker',
          role: 'MEMBER',
          chatChannelId: null,
        },
      ]);
      expect(prisma.teamMember.findMany).toHaveBeenCalledWith({
        where: {
          userId: 'user_1',
          status: 'APPROVED',
          team: { event: { status: { in: ['PUBLISHED', 'COMPLETED'] } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: expect.anything(),
      });
    });

    it('excludes pending requests and hidden events from the nav list', async () => {
      prisma.teamMember.findMany.mockResolvedValue([]);

      await expect(service.listMine('user_1')).resolves.toEqual([]);
      expect(prisma.teamMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'user_1',
            status: 'APPROVED',
          }),
        }),
      );
    });
  });

  describe('create', () => {
    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.participant.findUnique.mockResolvedValue({ id: 'participant_1' });
      prisma.team.findFirst.mockResolvedValue(null);
      prisma.teamMember.findUnique.mockResolvedValue(null);
      prisma.team.create.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.create.mockResolvedValue({ id: 'member_1' });
      prisma.team.findUniqueOrThrow.mockResolvedValue(TEAM_ROW);
    });

    it('creates a team and makes the creator its approved leader', async () => {
      await expect(
        service.create('event_1', 'user_1', {
          name: '  Night Owls  ',
          title: '  Transit planner  ',
          additionalMessage: '  We are building a transit planner.  ',
        }),
      ).resolves.toMatchObject({ id: 'team_1' });

      expect(prisma.team.create).toHaveBeenCalledWith({
        data: {
          eventId: 'event_1',
          createdById: 'user_1',
          name: 'Night Owls',
          title: 'Transit planner',
          additionalMessage: 'We are building a transit planner.',
        },
        select: { id: true },
      });
      expect(prisma.teamMember.create).toHaveBeenCalledWith({
        data: {
          eventId: 'event_1',
          teamId: 'team_1',
          userId: 'user_1',
          role: 'LEADER',
          status: 'APPROVED',
        },
      });
    });

    it('refuses a second team or pending request for the same event', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({ id: 'member_1' });

      await expect(
        service.create('event_1', 'user_1', {
          name: 'Other Team',
          title: 'Another idea',
          additionalMessage: 'We are building something else.',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.team.create).not.toHaveBeenCalled();
    });

    it('refuses a duplicate name regardless of case', async () => {
      prisma.team.findFirst.mockResolvedValue({ id: 'team_other' });

      await expect(
        service.create('event_1', 'user_2', {
          name: 'night owls',
          title: 'Another idea',
          additionalMessage: 'We are building something else.',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.teamMember.findUnique).not.toHaveBeenCalled();
    });

    it('refuses callers who are not accepted participants', async () => {
      prisma.participant.findUnique.mockResolvedValue(null);

      await expect(
        service.create('event_1', 'user_2', {
          name: 'Team',
          title: 'Idea',
          additionalMessage: 'Building something.',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses a non-published event', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'DRAFT' });

      await expect(
        service.create('event_1', 'user_1', {
          name: 'Team',
          title: 'Idea',
          additionalMessage: 'Building something.',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'LEADER',
        status: 'APPROVED',
      });
    });

    it('updates only the fields sent and returns the team detail', async () => {
      prisma.team.findFirst
        .mockResolvedValueOnce({ id: 'team_1' })
        .mockResolvedValueOnce(null);
      prisma.team.update.mockResolvedValue({
        ...TEAM_ROW,
        title: 'Updated title',
        updatedAt: new Date('2026-12-24T13:00:00.000Z'),
      });

      await expect(
        service.update('event_1', 'team_1', 'user_1', {
          title: '  Updated title  ',
        }),
      ).resolves.toMatchObject({ title: 'Updated title' });

      expect(prisma.team.update).toHaveBeenCalledWith({
        where: { id: 'team_1' },
        data: { title: 'Updated title' },
        select: expect.anything(),
      });
    });

    it('refuses a member who is not the leader', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'MEMBER',
        status: 'APPROVED',
      });

      await expect(
        service.update('event_1', 'team_1', 'user_2', { title: 'Nope' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.team.update).not.toHaveBeenCalled();
    });

    it('refuses a blank edit or duplicate name', async () => {
      await expect(
        service.update('event_1', 'team_1', 'user_1', {
          name: '   ',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      prisma.team.findFirst
        .mockResolvedValueOnce({ id: 'team_1' })
        .mockResolvedValueOnce({ id: 'team_other' });
      await expect(
        service.update('event_1', 'team_1', 'user_1', {
          name: 'Night Owls',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('join', () => {
    const actor = { id: 'user_2', name: 'Riley Chen' };

    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.participant.findUnique.mockResolvedValue({ id: 'participant_2' });
      prisma.team.findFirst.mockResolvedValue({
        id: 'team_1',
        name: 'Night Owls',
        createdById: 'user_1',
      });
      prisma.teamMember.findUnique.mockResolvedValue(null);
      prisma.teamMember.create.mockResolvedValue({ id: 'member_2' });
    });

    it('creates a pending membership request and notifies the leader with the requester id', async () => {
      await expect(
        service.join('event_1', 'team_1', actor),
      ).resolves.toEqual({
        teamId: 'team_1',
        teamName: 'Night Owls',
        status: 'PENDING',
      });
      expect(prisma.teamMember.create).toHaveBeenCalledWith({
        data: {
          eventId: 'event_1',
          teamId: 'team_1',
          userId: 'user_2',
          role: 'MEMBER',
          status: 'PENDING',
        },
        select: { id: true },
      });
      expect(notify).toHaveBeenCalledWith([
        {
          senderId: 'user_2',
          receiverId: 'user_1',
          message: 'Riley Chen requested to join Night Owls',
          data: {
            kind: 'team.joinRequested',
            eventId: 'event_1',
            teamId: 'team_1',
            userId: 'user_2',
            link: '/hackathon?id=event_1&teamId=team_1&userId=user_2',
          },
        },
      ]);
    });

    it('keeps the stored request when the notification queue fails', async () => {
      notify.mockRejectedValueOnce(new Error('Redis unavailable'));

      await expect(
        service.join('event_1', 'team_1', actor),
      ).resolves.toEqual({
        teamId: 'team_1',
        teamName: 'Night Owls',
        status: 'PENDING',
      });
    });

    it('refuses a second request or an existing membership', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'PENDING',
      });

      await expect(
        service.join('event_1', 'team_1', actor),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.teamMember.create).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    });

    it('refuses callers who are not accepted participants', async () => {
      prisma.participant.findUnique.mockResolvedValue(null);

      await expect(
        service.join('event_1', 'team_1', actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(notify).not.toHaveBeenCalled();
    });
  });

  describe('decideRequest', () => {
    const leader = { id: 'user_1', name: 'Avery Jumps' };

    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.team.findFirst.mockResolvedValue({
        id: 'team_1',
        name: 'Night Owls',
      });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'LEADER',
        status: 'APPROVED',
      });
      prisma.teamMember.findFirst.mockResolvedValue({
        id: 'member_2',
        userId: 'user_2',
      });
    });

    it('approves a pending request and notifies the requester', async () => {
      prisma.teamMember.update.mockResolvedValue({
        userId: 'user_2',
        status: 'APPROVED',
      });

      await expect(
        service.decideRequest('event_1', 'team_1', 'member_2', leader, 'accept'),
      ).resolves.toEqual({ id: 'user_2', status: 'APPROVED' });
      expect(prisma.teamMember.update).toHaveBeenCalledWith({
        where: { id: 'member_2' },
        data: { status: 'APPROVED' },
        select: { userId: true, status: true },
      });
      expect(notify).toHaveBeenCalledWith([
        {
          senderId: 'user_1',
          receiverId: 'user_2',
          message: 'Avery Jumps accepted your request to join Night Owls',
          data: {
            kind: 'team.requestAccepted',
            eventId: 'event_1',
            teamId: 'team_1',
            requestId: 'member_2',
            userId: 'user_2',
            status: 'APPROVED',
            link: '/hackathon?id=event_1',
          },
        },
      ]);
      expect(notifyMemberAddedToChannel).toHaveBeenCalledWith(
        'event_1',
        'team_1',
        'user_2',
        leader,
      );
    });

    it('keeps an approval when adding the member to the existing channel notices fails', async () => {
      prisma.teamMember.update.mockResolvedValue({
        userId: 'user_2',
        status: 'APPROVED',
      });
      notifyMemberAddedToChannel.mockRejectedValueOnce(new Error('database down'));

      await expect(
        service.decideRequest('event_1', 'team_1', 'member_2', leader, 'accept'),
      ).resolves.toEqual({ id: 'user_2', status: 'APPROVED' });
    });

    it('rejects a request by removing the pending row and notifies the requester', async () => {
      prisma.teamMember.delete.mockResolvedValue({ id: 'member_2' });

      await expect(
        service.decideRequest('event_1', 'team_1', 'member_2', leader, 'reject'),
      ).resolves.toEqual({ id: 'user_2', status: 'REJECTED' });
      expect(prisma.teamMember.delete).toHaveBeenCalledWith({
        where: { id: 'member_2' },
      });
      expect(notify).toHaveBeenCalledWith([
        {
          senderId: 'user_1',
          receiverId: 'user_2',
          message: 'Avery Jumps declined your request to join Night Owls',
          data: {
            kind: 'team.requestRejected',
            eventId: 'event_1',
            teamId: 'team_1',
            requestId: 'member_2',
            userId: 'user_2',
            status: 'REJECTED',
            link: '/hackathon?id=event_1',
          },
        },
      ]);
    });

    it('keeps the decision when notifying the requester fails', async () => {
      notify.mockRejectedValueOnce(new Error('Redis unavailable'));
      prisma.teamMember.delete.mockResolvedValue({ id: 'member_2' });

      await expect(
        service.decideRequest('event_1', 'team_1', 'member_2', leader, 'reject'),
      ).resolves.toEqual({ id: 'user_2', status: 'REJECTED' });
    });

    it('refuses a non-leader and an unknown request', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'MEMBER',
        status: 'APPROVED',
      });
      await expect(
        service.decideRequest(
          'event_1',
          'team_1',
          'member_2',
          { id: 'user_2', name: 'Riley Chen' },
          'accept',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'LEADER',
        status: 'APPROVED',
      });
      prisma.teamMember.findFirst.mockResolvedValue(null);
      await expect(
        service.decideRequest('event_1', 'team_1', 'missing', leader, 'accept'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(notify).not.toHaveBeenCalled();
    });
  });
});
