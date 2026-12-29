import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { PublicUser } from '../auth/session/public-user.js';
import { ChatService } from '../chat/chat.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTeamDto } from './dto/create-team.dto.js';
import type {
  TeamRequestDecision,
} from './dto/decide-team-request.dto.js';
import type { UpdateTeamDto } from './dto/update-team.dto.js';

/** Events whose teams the public page may read. */
const PUBLIC_STATUSES = ['PUBLISHED', 'COMPLETED'] as const;

const TEAM_DETAIL_SELECT = {
  id: true,
  eventId: true,
  name: true,
  title: true,
  additionalMessage: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true, image: true } },
  chatChannel: { select: { id: true } },
  members: {
    where: { status: 'APPROVED', role: 'MEMBER' },
    orderBy: { createdAt: 'asc' },
    select: {
      user: { select: { id: true, name: true, image: true } },
    },
  },
} satisfies Prisma.TeamSelect;

type TeamDetailRow = Prisma.TeamGetPayload<{
  select: typeof TEAM_DETAIL_SELECT;
}>;

const PENDING_REQUEST_SELECT = {
  id: true,
  createdAt: true,
  user: { select: { id: true, name: true, image: true } },
} satisfies Prisma.TeamMemberSelect;

type PendingRequestRow = Prisma.TeamMemberGetPayload<{
  select: typeof PENDING_REQUEST_SELECT;
}>;

const TEAM_SUMMARY_SELECT = {
  role: true,
  team: {
    select: {
      id: true,
      eventId: true,
      name: true,
      title: true,
      chatChannel: { select: { id: true } },
      event: { select: { title: true, status: true } },
    },
  },
} satisfies Prisma.TeamMemberSelect;

type TeamSummaryRow = Prisma.TeamMemberGetPayload<{
  select: typeof TEAM_SUMMARY_SELECT;
}>;

/** A person as team endpoints expose them; no email leaves these routes. */
export type TeamPerson = {
  id: string;
  name: string;
  image: string | null;
};

export type TeamDetail = {
  id: string;
  eventId: string;
  name: string;
  title: string;
  additionalMessage: string;
  createdAt: Date;
  updatedAt: Date;
  leader: TeamPerson;
  members: TeamPerson[];
  /** Null until the leader creates the team's single chat channel. */
  chatChannelId: string | null;
};

export type TeamRequest = {
  /** The TeamMember row id; the leader sends this to accept or reject. */
  id: string;
  userId: string;
  name: string;
  image: string | null;
  requestedAt: Date;
};

export type MyTeamResponse = {
  team: (TeamDetail & { pendingRequests: TeamRequest[] }) | null;
  pending: {
    teamId: string;
    teamName: string;
    requestedAt: Date;
  } | null;
};

export type MyTeamSummary = {
  id: string;
  eventId: string;
  eventTitle: string;
  eventStatus: 'PUBLISHED' | 'COMPLETED';
  name: string;
  title: string;
  role: 'LEADER' | 'MEMBER';
  chatChannelId: string | null;
};

export type JoinTeamResponse = {
  teamId: string;
  teamName: string;
  status: 'PENDING';
};

export type TeamRequestDecisionResponse = {
  id: string;
  status: 'APPROVED' | 'REJECTED';
};

function mapTeam(row: TeamDetailRow): TeamDetail {
  return {
    id: row.id,
    eventId: row.eventId,
    name: row.name,
    title: row.title,
    additionalMessage: row.additionalMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    leader: row.createdBy,
    members: row.members.map((member) => member.user),
    chatChannelId: row.chatChannel?.id ?? null,
  };
}

function mapPendingRequest(row: PendingRequestRow): TeamRequest {
  return {
    id: row.id,
    userId: row.user.id,
    name: row.user.name,
    image: row.user.image,
    requestedAt: row.createdAt,
  };
}

function mapTeamSummary(row: TeamSummaryRow): MyTeamSummary {
  return {
    id: row.team.id,
    eventId: row.team.eventId,
    eventTitle: row.team.event.title,
    eventStatus:
      row.team.event.status === 'COMPLETED' ? 'COMPLETED' : 'PUBLISHED',
    name: row.team.name,
    title: row.team.title,
    role: row.role,
    chatChannelId: row.team.chatChannel?.id ?? null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function uniqueTarget(error: unknown): string {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return '';
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.map(String).join(',');
  }
  return typeof target === 'string' ? target : '';
}

function trimmed(value: string, message: string): string {
  const result = value.trim();
  if (result.length === 0) {
    throw new BadRequestException(message);
  }
  return result;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly chat: ChatService,
  ) {}

  /** Public teams of a published or finished event. */
  async list(eventId: string): Promise<TeamDetail[]> {
    await this.requireVisibleEvent(eventId);
    const teams = await this.prisma.team.findMany({
      where: { eventId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: TEAM_DETAIL_SELECT,
    });
    return teams.map(mapTeam);
  }

  /**
   * The signed in caller's place in this event's team system: their approved
   * team (with pending requests when they lead it), a pending request, or
   * neither.
   */
  async mine(eventId: string, userId: string): Promise<MyTeamResponse> {
    await this.requireVisibleEvent(eventId);
    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: {
        teamId: true,
        role: true,
        status: true,
        createdAt: true,
        team: { select: TEAM_DETAIL_SELECT },
      },
    });
    if (membership === null) {
      return { team: null, pending: null };
    }

    if (membership.status === 'PENDING') {
      return {
        team: null,
        pending: {
          teamId: membership.teamId,
          teamName: membership.team.name,
          requestedAt: membership.createdAt,
        },
      };
    }

    const team = mapTeam(membership.team);
    let pendingRequests: TeamRequest[] = [];
    if (membership.role === 'LEADER') {
      const rows = await this.prisma.teamMember.findMany({
        where: {
          teamId: membership.teamId,
          status: 'PENDING',
          role: 'MEMBER',
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: PENDING_REQUEST_SELECT,
      });
      pendingRequests = rows.map(mapPendingRequest);
    }

    return { team: { ...team, pendingRequests }, pending: null };
  }

  /**
   * Every approved team the caller belongs to on a public event, newest
   * membership first. Pending requests and hidden events are left out, so the
   * nav list only links to workspaces the caller can actually open.
   */
  async listMine(userId: string): Promise<MyTeamSummary[]> {
    const rows = await this.prisma.teamMember.findMany({
      where: {
        userId,
        status: 'APPROVED',
        team: { event: { status: { in: [...PUBLIC_STATUSES] } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: TEAM_SUMMARY_SELECT,
    });
    return rows.map(mapTeamSummary);
  }

  /**
   * Starts a team for an accepted participant. The team and its leader
   * membership are written together; the unique `(eventId, userId)` rule means
   * an account cannot lead, join, or request two teams for one event.
   */
  async create(
    eventId: string,
    userId: string,
    input: CreateTeamDto,
  ): Promise<TeamDetail> {
    await this.requireOpenEvent(eventId);
    await this.requireAcceptedParticipant(eventId, userId);

    const name = trimmed(input.name, 'Team name cannot be blank.');
    const title = trimmed(input.title, 'Team title cannot be blank.');
    const additionalMessage = trimmed(
      input.additionalMessage,
      'Describe what your team wants to build.',
    );

    await this.assertUniqueName(eventId, name);
    const existing = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { id: true },
    });
    if (existing !== null) {
      throw new ConflictException(
        'You already belong to or have requested a team for this event.',
      );
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const team = await tx.team.create({
          data: {
            eventId,
            createdById: userId,
            name,
            title,
            additionalMessage,
          },
          select: { id: true },
        });
        await tx.teamMember.create({
          data: {
            eventId,
            teamId: team.id,
            userId,
            role: 'LEADER',
            status: 'APPROVED',
          },
        });
        return tx.team.findUniqueOrThrow({
          where: { id: team.id },
          select: TEAM_DETAIL_SELECT,
        });
      });
      return mapTeam(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        if (uniqueTarget(error).toLowerCase().includes('name')) {
          throw new ConflictException(
            'A team with that name already exists for this event.',
          );
        }
        throw new ConflictException(
          'You already belong to or have requested a team for this event.',
        );
      }
      throw error;
    }
  }

  /** Leader-only partial edit of the team's details. */
  async update(
    eventId: string,
    teamId: string,
    userId: string,
    input: UpdateTeamDto,
  ): Promise<TeamDetail> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);

    const data: {
      name?: string;
      title?: string;
      additionalMessage?: string;
    } = {};
    if (input.name !== undefined) {
      data.name = trimmed(input.name, 'Team name cannot be blank.');
    }
    if (input.title !== undefined) {
      data.title = trimmed(input.title, 'Team title cannot be blank.');
    }
    if (input.additionalMessage !== undefined) {
      data.additionalMessage = trimmed(
        input.additionalMessage,
        'Describe what your team wants to build.',
      );
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Provide at least one team field to update.');
    }
    if (data.name !== undefined) {
      await this.assertUniqueName(eventId, data.name, teamId);
    }

    try {
      const updated = await this.prisma.team.update({
        where: { id: teamId },
        data,
        select: TEAM_DETAIL_SELECT,
      });
      return mapTeam(updated);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A team with that name already exists for this event.',
        );
      }
      throw error;
    }
  }

  /**
   * An accepted participant asks to join a team; the leader decides. The
   * request is stored first, then the leader gets an in-app notice carrying
   * the requester's userId and a deep link back to this team's pending list.
   */
  async join(
    eventId: string,
    teamId: string,
    actor: Pick<PublicUser, 'id' | 'name'>,
  ): Promise<JoinTeamResponse> {
    await this.requireOpenEvent(eventId);
    await this.requireAcceptedParticipant(eventId, actor.id);
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, eventId },
      select: { id: true, name: true, createdById: true },
    });
    if (team === null) {
      throw new NotFoundException('No team with that id on this event.');
    }

    const existing = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId: actor.id } },
      select: { teamId: true, status: true },
    });
    if (existing !== null) {
      if (existing.teamId === teamId && existing.status === 'APPROVED') {
        throw new ConflictException('You are already a member of this team.');
      }
      if (existing.teamId === teamId && existing.status === 'PENDING') {
        throw new ConflictException(
          'You already have a pending request to join this team.',
        );
      }
      throw new ConflictException(
        'You already belong to or have requested a team for this event.',
      );
    }

    try {
      await this.prisma.teamMember.create({
        data: {
          eventId,
          teamId,
          userId: actor.id,
          role: 'MEMBER',
          status: 'PENDING',
        },
        select: { id: true },
      });
      await this.notifyJoinRequest(eventId, team, actor);
      return { teamId: team.id, teamName: team.name, status: 'PENDING' };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'You already belong to or have requested a team for this event.',
        );
      }
      throw error;
    }
  }

  /**
   * The leader accepts or turns down one pending request and the requester is
   * notified of the outcome.
   */
  async decideRequest(
    eventId: string,
    teamId: string,
    requestId: string,
    actor: Pick<PublicUser, 'id' | 'name'>,
    action: TeamRequestDecision,
  ): Promise<TeamRequestDecisionResponse> {
    await this.requireOpenEvent(eventId);
    const team = await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, actor.id);

    const request = await this.prisma.teamMember.findFirst({
      where: {
        id: requestId,
        teamId,
        status: 'PENDING',
        role: 'MEMBER',
      },
      select: { id: true, userId: true },
    });
    if (request === null) {
      throw new NotFoundException(
        'No pending request with that id on this team.',
      );
    }

    if (action === 'reject') {
      await this.prisma.teamMember.delete({ where: { id: request.id } });
      await this.notifyRequestDecision(eventId, team, request, actor, 'REJECTED');
      return { id: request.userId, status: 'REJECTED' };
    }

    const approved = await this.prisma.teamMember.update({
      where: { id: request.id },
      data: { status: 'APPROVED' },
      select: { userId: true, status: true },
    });
    await this.notifyRequestDecision(
      eventId,
      team,
      { id: request.id, userId: approved.userId },
      actor,
      'APPROVED',
    );
    try {
      await this.chat.notifyMemberAddedToChannel(
        eventId,
        teamId,
        approved.userId,
        actor,
      );
    } catch (error) {
      this.logger.error(
        `Could not add user ${approved.userId} to team ${teamId} chat notices: ${describeError(error)}`,
      );
    }
    return { id: approved.userId, status: 'APPROVED' };
  }

  /**
   * Queue the leader's notice. A notification is best effort like the other
   * inbox producers: a Redis hiccup must not undo a request that is stored.
   */
  private async notifyJoinRequest(
    eventId: string,
    team: { id: string; name: string; createdById: string },
    actor: Pick<PublicUser, 'id' | 'name'>,
  ): Promise<void> {
    const link =
      `/hackathon?id=${encodeURIComponent(eventId)}` +
      `&teamId=${encodeURIComponent(team.id)}` +
      `&userId=${encodeURIComponent(actor.id)}`;
    try {
      await this.notifications.notify([
        {
          senderId: actor.id,
          receiverId: team.createdById,
          message: `${actor.name} requested to join ${team.name}`,
          data: {
            kind: 'team.joinRequested',
            eventId,
            teamId: team.id,
            userId: actor.id,
            link,
          },
        },
      ]);
    } catch (error) {
      this.logger.error(
        `Could not notify team leader ${team.createdById} of ${actor.id}'s request: ${describeError(error)}`,
      );
    }
  }

  /**
   * Tell the requester whether the leader accepted or declined them. Like the
   * join notice this is best effort: the decision is already stored.
   */
  private async notifyRequestDecision(
    eventId: string,
    team: { id: string; name: string },
    request: { id: string; userId: string },
    actor: Pick<PublicUser, 'id' | 'name'>,
    status: 'APPROVED' | 'REJECTED',
  ): Promise<void> {
    const accepted = status === 'APPROVED';
    const link = `/hackathon?id=${encodeURIComponent(eventId)}`;
    try {
      await this.notifications.notify([
        {
          senderId: actor.id,
          receiverId: request.userId,
          message: accepted
            ? `${actor.name} accepted your request to join ${team.name}`
            : `${actor.name} declined your request to join ${team.name}`,
          data: {
            kind: accepted ? 'team.requestAccepted' : 'team.requestRejected',
            eventId,
            teamId: team.id,
            requestId: request.id,
            userId: request.userId,
            status,
            link,
          },
        },
      ]);
    } catch (error) {
      this.logger.error(
        `Could not notify user ${request.userId} of ${status.toLowerCase()} request ${request.id}: ${describeError(error)}`,
      );
    }
  }

  private async requireVisibleEvent(eventId: string): Promise<void> {
    const event = await this.prisma.hackathonEvent.findFirst({
      where: {
        id: eventId,
        status: { in: [...PUBLIC_STATUSES] },
      },
      select: { id: true },
    });
    if (event === null) {
      throw new NotFoundException('No event with that id.');
    }
  }

  private async requireOpenEvent(eventId: string): Promise<void> {
    const event = await this.prisma.hackathonEvent.findUnique({
      where: { id: eventId },
      select: { status: true },
    });
    if (event === null) {
      throw new NotFoundException('No event with that id.');
    }
    if (event.status !== 'PUBLISHED') {
      throw new BadRequestException(
        'Teams are only open while the event is published.',
      );
    }
  }

  private async requireAcceptedParticipant(
    eventId: string,
    userId: string,
  ): Promise<void> {
    const participant = await this.prisma.participant.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { id: true },
    });
    if (participant === null) {
      throw new ForbiddenException(
        'Only accepted participants can create or join a team for this event.',
      );
    }
  }

  private async requireTeam(
    eventId: string,
    teamId: string,
  ): Promise<{ id: string; name: string }> {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, eventId },
      select: { id: true, name: true },
    });
    if (team === null) {
      throw new NotFoundException('No team with that id on this event.');
    }
    return team;
  }

  private async requireLeader(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<void> {
    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { teamId: true, role: true, status: true },
    });
    if (
      membership === null ||
      membership.teamId !== teamId ||
      membership.role !== 'LEADER' ||
      membership.status !== 'APPROVED'
    ) {
      throw new ForbiddenException(
        'Only the team leader can edit this team or decide its requests.',
      );
    }
  }

  private async assertUniqueName(
    eventId: string,
    name: string,
    excludeTeamId?: string,
  ): Promise<void> {
    const clash = await this.prisma.team.findFirst({
      where: {
        eventId,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeTeamId === undefined
          ? {}
          : { id: { not: excludeTeamId } }),
      },
      select: { id: true },
    });
    if (clash !== null) {
      throw new ConflictException(
        'A team with that name already exists for this event.',
      );
    }
  }
}
