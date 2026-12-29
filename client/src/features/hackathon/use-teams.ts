import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authErrorMessage } from '../../lib/auth-error';
import { pushMessage } from '../messages/message-store';
import {
  createTeam,
  decideTeamRequest,
  getMyTeam,
  listMyTeams,
  listTeams,
  requestToJoinTeam,
  teamKeys,
  updateTeam,
} from './team-api';
import type { TeamInput, TeamRequestDecision } from './team-api';

/** Public teams of one event. */
export function useEventTeams(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: teamKeys.list(eventId),
    queryFn: () => listTeams(eventId),
    enabled: enabled && eventId.length > 0,
    retry: false,
    staleTime: 30_000,
  });
}

/**
 * The signed in caller's team or pending request for one event. The key carries
 * the user id so signing out and signing in as someone else never reuses the
 * previous account's private team state.
 */
export function useMyTeam(eventId: string, userId: string | null) {
  return useQuery({
    queryKey: teamKeys.mine(eventId, userId),
    queryFn: () => getMyTeam(eventId),
    enabled: userId !== null && eventId.length > 0,
    retry: false,
  });
}

/**
 * The signed in caller's approved teams across events, for the nav switcher.
 * It waits until the menu opens so a page view does not add a request, and
 * team mutations invalidate it through the shared `event-teams` prefix.
 */
export function useMyTeams(userId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: teamKeys.myTeams(userId),
    queryFn: () => listMyTeams(),
    enabled: userId !== null && enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useCreateTeam(eventId: string, eventTitle: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: TeamInput) => createTeam(eventId, input),
    onSuccess: (team) => {
      pushMessage({
        tone: 'success',
        title: 'Team created',
        body: `${team.name} is recruiting for ${eventTitle}.`,
      });
      void queryClient.invalidateQueries({ queryKey: teamKeys.all });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not create team',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useUpdateTeam(eventId: string, eventTitle: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      teamId,
      input,
    }: {
      teamId: string;
      input: Partial<TeamInput>;
    }) => updateTeam(eventId, teamId, input),
    onSuccess: (team) => {
      pushMessage({
        tone: 'success',
        title: 'Team updated',
        body: `${team.name} was updated for ${eventTitle}.`,
      });
      void queryClient.invalidateQueries({ queryKey: teamKeys.all });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not update team',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useRequestToJoinTeam(eventId: string, eventTitle: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (teamId: string) => requestToJoinTeam(eventId, teamId),
    onSuccess: (result) => {
      pushMessage({
        tone: 'success',
        title: 'Request sent',
        body: `The leader of ${result.teamName} will review your request to join ${eventTitle}.`,
      });
      void queryClient.invalidateQueries({ queryKey: teamKeys.all });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not send request',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useDecideTeamRequest(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      teamId,
      requestId,
      action,
    }: {
      teamId: string;
      requestId: string;
      action: TeamRequestDecision;
    }) => decideTeamRequest(eventId, teamId, requestId, action),
    onSuccess: (result) => {
      pushMessage({
        tone: 'success',
        title: result.status === 'APPROVED' ? 'Member accepted' : 'Request declined',
        body:
          result.status === 'APPROVED'
            ? 'They are now listed as a team member.'
            : 'The pending request was removed.',
      });
      void queryClient.invalidateQueries({ queryKey: teamKeys.all });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not update request',
        body: authErrorMessage(error),
      });
    },
  });
}
