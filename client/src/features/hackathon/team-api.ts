import { apiFetch } from '../../lib/api-client';

/** A person as team endpoints return them. */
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
  createdAt: string;
  updatedAt: string;
  leader: TeamPerson;
  members: TeamPerson[];
  /** Null until the leader creates the team's single chat channel. */
  chatChannelId: string | null;
};

export type TeamRequest = {
  /** The TeamMember row id sent back when accepting or rejecting. */
  id: string;
  userId: string;
  name: string;
  image: string | null;
  requestedAt: string;
};

export type MyTeam = TeamDetail & {
  pendingRequests: TeamRequest[];
};

export type MyTeamState = {
  team: MyTeam | null;
  pending: {
    teamId: string;
    teamName: string;
    requestedAt: string;
  } | null;
};

export type TeamInput = {
  name: string;
  title: string;
  additionalMessage: string;
};

export type TeamRequestDecision = 'accept' | 'reject';

export const teamKeys = {
  all: ['event-teams'] as const,
  list: (eventId: string) => ['event-teams', eventId, 'list'] as const,
  /** Scoped by user: pending requests and membership are private to one account. */
  mine: (eventId: string, userId: string | null) =>
    ['event-teams', eventId, 'mine', userId] as const,
};

export function listTeams(eventId: string): Promise<TeamDetail[]> {
  return apiFetch<TeamDetail[]>(
    `/events/${encodeURIComponent(eventId)}/teams`,
  );
}

export function getMyTeam(eventId: string): Promise<MyTeamState> {
  return apiFetch<MyTeamState>(
    `/events/${encodeURIComponent(eventId)}/teams/mine`,
  );
}

export function createTeam(
  eventId: string,
  input: TeamInput,
): Promise<TeamDetail> {
  return apiFetch<TeamDetail>(
    `/events/${encodeURIComponent(eventId)}/teams`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function updateTeam(
  eventId: string,
  teamId: string,
  input: Partial<TeamInput>,
): Promise<TeamDetail> {
  return apiFetch<TeamDetail>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function requestToJoinTeam(
  eventId: string,
  teamId: string,
): Promise<{ teamId: string; teamName: string; status: 'PENDING' }> {
  return apiFetch<{ teamId: string; teamName: string; status: 'PENDING' }>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/join`,
    { method: 'POST' },
  );
}

export function decideTeamRequest(
  eventId: string,
  teamId: string,
  requestId: string,
  action: TeamRequestDecision,
): Promise<{ id: string; status: 'APPROVED' | 'REJECTED' }> {
  return apiFetch<{ id: string; status: 'APPROVED' | 'REJECTED' }>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/requests/${encodeURIComponent(requestId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    },
  );
}
