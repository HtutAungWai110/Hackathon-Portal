import { Link } from 'react-router';
import { UserAvatar } from '../../components/UserAvatar';
import type { HackathonStatus } from './hackathon-api';
import { hackathonPath } from './paths';
import type { MyTeam } from './team-api';

type TeamDetailsProps = {
  team: MyTeam;
  status: HackathonStatus;
  eventTitle: string;
  viewerId: string | null;
  isLeader: boolean;
  canEdit: boolean;
  onEdit: () => void;
};

/**
 * The team dossier beside the page chat: what the team is building, who leads
 * it, and the approved roster. Editing stays behind the leader's published
 * event rule, the same one the API enforces.
 */
export function TeamDetails({
  team,
  status,
  eventTitle,
  viewerId,
  isLeader,
  canEdit,
  onEdit,
}: TeamDetailsProps) {
  const total = team.members.length + 1;
  const chatState =
    team.chatChannelId === null
      ? 'Not opened yet'
      : status === 'PUBLISHED'
        ? 'Encrypted and open'
        : 'Read-only history';

  return (
    <section className="team-details" aria-labelledby="team-details-title">
      <div className="team-details__head">
        <div className="team-details__heading">
          <p className="hackathon-eyebrow">Team dossier</p>
          <h2 className="team-details__title" id="team-details-title">
            {team.name}
          </h2>
          <p className="team-details__subtitle">{team.title}</p>
        </div>
        {canEdit ? (
          <button
            className="button button--quiet team-details__edit"
            type="button"
            onClick={onEdit}
          >
            Edit team
          </button>
        ) : null}
      </div>

      <p className="team-details__message">{team.additionalMessage}</p>

      <dl className="team-details__facts">
        <div className="team-details__fact">
          <dt>Event</dt>
          <dd>
            <Link className="text-link" to={hackathonPath(team.eventId)}>
              {eventTitle}
            </Link>
          </dd>
        </div>
        <div className="team-details__fact">
          <dt>Roster</dt>
          <dd>
            {total} {total === 1 ? 'approved member' : 'approved members'}
          </dd>
        </div>
        <div className="team-details__fact">
          <dt>Team chat</dt>
          <dd>{chatState}</dd>
        </div>
      </dl>

      <div className="team-details__roster-block">
        <p className="team-details__label">Leader</p>
        <div className="team-details__person team-details__person--leader">
          <UserAvatar
            name={team.leader.name}
            image={team.leader.image}
            className="team-details__avatar team-details__avatar--leader"
          />
          <span className="team-details__person-name">
            {team.leader.name}
            {team.leader.id === viewerId ? ' (you)' : ''}
          </span>
          <span className="team-details__role">Leader</span>
        </div>
      </div>

      <div className="team-details__roster-block">
        <p className="team-details__label">Members</p>
        {team.members.length > 0 ? (
          <ul className="team-details__roster" aria-label="Team members">
            {team.members.map((member) => (
              <li className="team-details__person" key={member.id}>
                <UserAvatar
                  name={member.name}
                  image={member.image}
                  className="team-details__avatar"
                />
                <span className="team-details__person-name">
                  {member.name}
                  {member.id === viewerId ? ' (you)' : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="team-details__empty">
            No approved members yet. Accept a join request to grow the roster.
          </p>
        )}
      </div>

      {!isLeader ? (
        <p className="team-details__note">
          Only the team leader can edit these details or decide join requests.
        </p>
      ) : status !== 'PUBLISHED' ? (
        <p className="team-details__note">
          This event has closed. Team details and join requests are read-only.
        </p>
      ) : null}
    </section>
  );
}
