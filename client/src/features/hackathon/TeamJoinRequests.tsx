import { useState } from 'react';
import { UserAvatar } from '../../components/UserAvatar';
import { authErrorMessage } from '../../lib/auth-error';
import { formatMoment } from '../../lib/event-display';
import type { TeamRequest } from './team-api';
import { useDecideTeamRequest } from './use-teams';

type TeamJoinRequestsProps = {
  eventId: string;
  teamId: string;
  requests: TeamRequest[];
};

/**
 * The leader's pending join requests on the team workspace, using the same
 * decision mutation and rows as the event board so both stay in sync.
 */
export function TeamJoinRequests({
  eventId,
  teamId,
  requests,
}: TeamJoinRequestsProps) {
  const decideTeamRequest = useDecideTeamRequest(eventId);
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(
    null,
  );

  async function decide(requestId: string, action: 'accept' | 'reject') {
    setDecidingRequestId(requestId);
    try {
      await decideTeamRequest.mutateAsync({ teamId, requestId, action });
    } catch {
      // The global message queue and the alert below report the reason.
    } finally {
      setDecidingRequestId(null);
    }
  }

  return (
    <section
      className="team-details team-requests"
      aria-labelledby="team-page-requests-title"
    >
      <div className="team-details__head">
        <div className="team-details__heading">
          <p className="hackathon-eyebrow">Roster</p>
          <h2
            className="team-details__section-title"
            id="team-page-requests-title"
          >
            Join requests
            <span className="team-details__count">{requests.length}</span>
          </h2>
        </div>
      </div>

      <ul className="event-teams__request-list team-requests__list">
        {requests.map((request) => (
          <li className="event-teams__request" key={request.id}>
            <UserAvatar
              name={request.name}
              image={request.image}
              className="event-teams__request-avatar"
            />
            <span className="event-teams__request-copy">
              <span className="event-teams__request-name">{request.name}</span>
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
        <p className="alert" role="alert">
          {authErrorMessage(decideTeamRequest.error)}
        </p>
      ) : null}
    </section>
  );
}
