import { useEffect, useRef, useState } from 'react';
import { UserAvatar } from '../../components/UserAvatar';
import { authErrorMessage } from '../../lib/auth-error';
import { formatMoment } from '../../lib/event-display';
import { useChatWindowStore } from '../chat/chat-window-store';
import { useCreateTeamChat } from '../chat/use-chat';
import type { HackathonStatus } from './hackathon-api';
import { TeamCard } from './TeamCard';
import { TeamFormDialog } from './TeamFormDialog';
import type { MyTeam, TeamDetail, TeamInput } from './team-api';
import {
  useCreateTeam,
  useDecideTeamRequest,
  useEventTeams,
  useMyTeam,
  useRequestToJoinTeam,
  useUpdateTeam,
} from './use-teams';

type EventTeamsProps = {
  eventId: string;
  eventTitle: string;
  status: HackathonStatus;
  viewerId: string | null;
  /** True when the signed in viewer holds an accepted place at this event. */
  viewerIsParticipant: boolean;
  /** Team named by a join-request notification, if the page was opened from one. */
  focusTeamId: string | null;
  /** Requester named by that notification; their pending row gets highlighted. */
  focusUserId: string | null;
};

type FormState =
  | { mode: 'create' }
  | { mode: 'edit'; team: MyTeam };

/**
 * The team board under an event's story. Visitors can read every team;
 * accepted participants can start one team, request to join one, and leaders
 * manage their requests and details.
 */
export function EventTeams({
  eventId,
  eventTitle,
  status,
  viewerId,
  viewerIsParticipant,
  focusTeamId,
  focusUserId,
}: EventTeamsProps) {
  const teams = useEventTeams(eventId, true);
  const mine = useMyTeam(eventId, viewerId);
  const createTeam = useCreateTeam(eventId, eventTitle);
  const updateTeam = useUpdateTeam(eventId, eventTitle);
  const joinTeam = useRequestToJoinTeam(eventId, eventTitle);
  const decideTeamRequest = useDecideTeamRequest(eventId);
  const createTeamChat = useCreateTeamChat(eventId);
  const openChatWindow = useChatWindowStore((state) => state.open);

  const [formState, setFormState] = useState<FormState | null>(null);
  const [creatingChatTeamId, setCreatingChatTeamId] = useState<string | null>(
    null,
  );
  const [joiningTeamId, setJoiningTeamId] = useState<string | null>(null);
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(
    null,
  );
  const sectionRef = useRef<HTMLElement>(null);
  const requestRefs = useRef(new Map<string, HTMLLIElement>());
  const refetchedFocusKey = useRef<string | null>(null);

  const teamRows: TeamDetail[] = teams.data ?? [];
  const myTeam = mine.data?.team ?? null;
  const pending = mine.data?.pending ?? null;
  const isLeader =
    myTeam !== null && viewerId !== null && myTeam.leader.id === viewerId;
  const focusKey =
    focusUserId === null ? null : `${focusTeamId ?? ''}:${focusUserId}`;
  const focusedRequest =
    focusUserId !== null &&
    myTeam !== null &&
    isLeader &&
    (focusTeamId === null || focusTeamId === myTeam.id)
      ? (myTeam.pendingRequests.find(
          (request) => request.userId === focusUserId,
        ) ?? null)
      : null;
  const focusedRequestId = focusedRequest?.id ?? null;
  const refetchMine = mine.refetch;

  // A live notice can arrive after this page's cached team state was fetched,
  // so pull the leader's pending list once when the link names a missing row.
  useEffect(() => {
    if (focusKey === null || focusUserId === null) {
      return;
    }
    if (!mine.isSuccess || myTeam === null || !isLeader) {
      return;
    }
    if (focusTeamId !== null && focusTeamId !== myTeam.id) {
      return;
    }
    if (
      myTeam.pendingRequests.some(
        (request) => request.userId === focusUserId,
      )
    ) {
      return;
    }
    if (refetchedFocusKey.current === focusKey) {
      return;
    }
    refetchedFocusKey.current = focusKey;
    void refetchMine();
  }, [
    focusKey,
    focusUserId,
    focusTeamId,
    isLeader,
    myTeam,
    mine.isSuccess,
    refetchMine,
  ]);

  // Bring the matching request into view when the focus target resolves.
  useEffect(() => {
    if (focusedRequestId === null) {
      return;
    }
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target =
      requestRefs.current.get(focusedRequestId) ?? sectionRef.current;
    target?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [focusedRequestId, focusKey]);
  const canParticipate =
    status === 'PUBLISHED' && viewerId !== null && viewerIsParticipant;
  const canCreate =
    canParticipate &&
    mine.isSuccess &&
    myTeam === null &&
    pending === null;
  const canJoinAny =
    canParticipate &&
    mine.isSuccess &&
    myTeam === null &&
    pending === null;

  const dialogPending =
    formState?.mode === 'edit'
      ? updateTeam.isPending
      : createTeam.isPending;
  const dialogError =
    formState?.mode === 'edit'
      ? updateTeam.error !== null
        ? authErrorMessage(updateTeam.error)
        : null
      : createTeam.error !== null
        ? authErrorMessage(createTeam.error)
        : null;
  const initialValues: TeamInput =
    formState?.mode === 'edit'
      ? {
          name: formState.team.name,
          title: formState.team.title,
          additionalMessage: formState.team.additionalMessage,
        }
      : { name: '', title: '', additionalMessage: '' };

  function openCreate() {
    createTeam.reset();
    updateTeam.reset();
    setFormState({ mode: 'create' });
  }

  function openEdit(team: MyTeam) {
    createTeam.reset();
    updateTeam.reset();
    setFormState({ mode: 'edit', team });
  }

  function closeForm() {
    if (dialogPending) {
      return;
    }
    createTeam.reset();
    updateTeam.reset();
    setFormState(null);
  }

  async function submitTeam(values: TeamInput) {
    if (formState === null) {
      return;
    }
    if (formState.mode === 'edit') {
      await updateTeam.mutateAsync({
        teamId: formState.team.id,
        input: values,
      });
    } else {
      await createTeam.mutateAsync(values);
    }
    setFormState(null);
  }

  async function requestJoin(teamId: string) {
    if (!canJoinAny) {
      return;
    }
    setJoiningTeamId(teamId);
    try {
      await joinTeam.mutateAsync(teamId);
    } catch {
      // The section alert and global message queue report the reason.
    } finally {
      setJoiningTeamId(null);
    }
  }

  function openTeamChat(team: TeamDetail) {
    if (viewerId === null || team.chatChannelId === null) {
      return;
    }
    openChatWindow({
      ownerId: viewerId,
      eventId,
      teamId: team.id,
      teamName: team.name,
      channelId: team.chatChannelId,
      canWrite: status === 'PUBLISHED',
    });
  }

  async function createChatForTeam(team: TeamDetail) {
    if (
      viewerId === null ||
      team.chatChannelId !== null ||
      creatingChatTeamId !== null
    ) {
      return;
    }
    setCreatingChatTeamId(team.id);
    try {
      const channel = await createTeamChat.mutateAsync({
        teamId: team.id,
        teamName: team.name,
      });
      openChatWindow({
        ownerId: viewerId,
        eventId,
        teamId: team.id,
        teamName: team.name,
        channelId: channel.id,
        canWrite: status === 'PUBLISHED',
      });
    } catch {
      // The card action and global message queue report the reason.
    } finally {
      setCreatingChatTeamId(null);
    }
  }

  async function decide(requestId: string, action: 'accept' | 'reject') {
    if (myTeam === null) {
      return;
    }
    setDecidingRequestId(requestId);
    try {
      await decideTeamRequest.mutateAsync({
        teamId: myTeam.id,
        requestId,
        action,
      });
    } catch {
      // The section alert and global message queue report the reason.
    } finally {
      setDecidingRequestId(null);
    }
  }

  const participationNote =
    status !== 'PUBLISHED'
      ? 'Teams are read-only after the event closes.'
      : viewerId === null
        ? 'Sign in as an accepted participant to create or join a team.'
        : !viewerIsParticipant
          ? 'Only accepted participants can create or join a team for this event.'
          : null;

  return (
    <section
      ref={sectionRef}
      className="event-teams"
      aria-labelledby="event-teams-title"
    >
      <div className="event-teams__head">
        <div className="event-teams__heading">
          <h2 className="hackathon-section__title" id="event-teams-title">
            Teams
            {teams.isSuccess ? (
              <span className="event-teams__count">{teamRows.length}</span>
            ) : null}
          </h2>
          <p className="event-teams__lede">
            Join a team to build together, or start one to recruit members.
          </p>
        </div>

        {canCreate ? (
          <button
            className="button button--primary event-teams__create"
            type="button"
            onClick={openCreate}
          >
            Create team to recruit members
          </button>
        ) : null}
      </div>

      {participationNote !== null ? (
        <p className="event-teams__note">{participationNote}</p>
      ) : null}

      {pending !== null ? (
        <p className="event-teams__status" role="status">
          Your request to join <strong>{pending.teamName}</strong> is waiting
          for the team leader.
          {formatMoment(pending.requestedAt) === null
            ? ''
            : ` Requested ${formatMoment(pending.requestedAt)}.`}
        </p>
      ) : null}

      {mine.error !== null ? (
        <div className="event-teams__error" role="alert">
          <p>{authErrorMessage(mine.error)}</p>
          <button
            className="text-link"
            type="button"
            onClick={() => void mine.refetch()}
          >
            Try again
          </button>
        </div>
      ) : null}

      {teams.isPending ? (
        <p className="event-teams__note" role="status">
          Loading teams…
        </p>
      ) : null}

      {teams.error !== null ? (
        <div className="event-teams__error" role="alert">
          <p>{authErrorMessage(teams.error)}</p>
          <button
            className="text-link"
            type="button"
            onClick={() => void teams.refetch()}
          >
            Try again
          </button>
        </div>
      ) : null}

      {teams.isSuccess && teamRows.length === 0 ? (
        <p className="event-teams__note">
          No teams yet. Accepted participants can start the first one.
        </p>
      ) : null}

      {teamRows.length > 0 ? (
        <ul className="event-teams__list">
          {teamRows.map((team) => {
            const isOwnTeam = myTeam !== null && myTeam.id === team.id;
            return (
              <li className="event-teams__item" key={team.id}>
                <TeamCard
                  team={team}
                  isOwnTeam={isOwnTeam}
                  isLeader={isOwnTeam && isLeader}
                  canEdit={status === 'PUBLISHED' && isOwnTeam && isLeader}
                  canOpenChat={isOwnTeam && team.chatChannelId !== null}
                  canCreateChat={
                    status === 'PUBLISHED' &&
                    isOwnTeam &&
                    isLeader &&
                    team.chatChannelId === null
                  }
                  creatingChat={creatingChatTeamId === team.id}
                  canJoin={canJoinAny && !isOwnTeam}
                  joining={joiningTeamId === team.id}
                  onJoin={(teamId) => {
                    void requestJoin(teamId);
                  }}
                  onEdit={() => {
                    if (myTeam !== null) {
                      openEdit(myTeam);
                    }
                  }}
                  onOpenChat={() => {
                    openTeamChat(team);
                  }}
                  onCreateChat={() => {
                    void createChatForTeam(team);
                  }}
                />
              </li>
            );
          })}
        </ul>
      ) : null}

      {joinTeam.error !== null ? (
        <p className="event-teams__alert" role="alert">
          {authErrorMessage(joinTeam.error)}
        </p>
      ) : null}

      {createTeamChat.error !== null ? (
        <p className="event-teams__alert" role="alert">
          {authErrorMessage(createTeamChat.error)}
        </p>
      ) : null}

      {status === 'PUBLISHED' &&
      myTeam !== null &&
      isLeader &&
      myTeam.pendingRequests.length > 0 ? (
        <section
          className="event-teams__requests"
          aria-labelledby="team-requests-title"
        >
          <h3 className="event-teams__requests-title" id="team-requests-title">
            Join requests
            <span className="event-teams__count">
              {myTeam.pendingRequests.length}
            </span>
          </h3>
          <ul className="event-teams__request-list">
            {myTeam.pendingRequests.map((request) => (
              <li
                className={
                  request.id === focusedRequestId
                    ? 'event-teams__request event-teams__request--highlighted'
                    : 'event-teams__request'
                }
                key={request.id}
                ref={(node) => {
                  if (node === null) {
                    requestRefs.current.delete(request.id);
                  } else {
                    requestRefs.current.set(request.id, node);
                  }
                }}
              >
                <UserAvatar
                  name={request.name}
                  image={request.image}
                  className="event-teams__request-avatar"
                />
                <span className="event-teams__request-copy">
                  <span className="event-teams__request-name">
                    {request.name}
                  </span>
                  <span className="event-teams__request-time">
                    {formatMoment(request.requestedAt) === null
                      ? 'Requested to join'
                      : `Requested ${formatMoment(request.requestedAt)}`}
                  </span>
                </span>
                <span className="event-teams__request-actions">
                  <button
                    className="button button--primary event-teams__request-action"
                    type="button"
                    disabled={decidingRequestId === request.id}
                    onClick={() => {
                      void decide(request.id, 'accept');
                    }}
                  >
                    Accept
                  </button>
                  <button
                    className="button button--quiet event-teams__request-action"
                    type="button"
                    disabled={decidingRequestId === request.id}
                    onClick={() => {
                      void decide(request.id, 'reject');
                    }}
                  >
                    Reject
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {decideTeamRequest.error !== null ? (
            <p className="event-teams__alert" role="alert">
              {authErrorMessage(decideTeamRequest.error)}
            </p>
          ) : null}
        </section>
      ) : null}

      <TeamFormDialog
        open={formState !== null}
        mode={formState?.mode === 'edit' ? 'edit' : 'create'}
        initialValues={initialValues}
        submitting={dialogPending}
        error={dialogError}
        onCancel={closeForm}
        onSubmit={submitTeam}
      />
    </section>
  );
}
