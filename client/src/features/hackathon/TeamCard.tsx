import { Link } from 'react-router';
import { UserAvatar } from '../../components/UserAvatar';
import { teamPath } from './paths';
import type { TeamDetail } from './team-api';

type TeamCardProps = {
  team: TeamDetail;
  /** True for the signed in caller's own approved team. */
  isOwnTeam: boolean;
  isLeader: boolean;
  /** Leader of a published event; completed events are read-only. */
  canEdit: boolean;
  canJoin: boolean;
  joining: boolean;
  onJoin: (teamId: string) => void;
  onEdit: () => void;
};

/**
 * One recruiting team as the event page lists it. A joined team card is a
 * stretched link into its workspace; the edit button stays above the link so
 * both actions keep their own focus and click targets.
 */
export function TeamCard({
  team,
  isOwnTeam,
  isLeader,
  canEdit,
  canJoin,
  joining,
  onJoin,
  onEdit,
}: TeamCardProps) {
  return (
    <article
      className={
        isOwnTeam
          ? 'team-card team-card--own team-card--linked'
          : 'team-card'
      }
    >
      <header className="team-card__head">
        <div className="team-card__heading">
          <div className="team-card__meta">
            <span className="team-card__eyebrow">Team</span>
            {isOwnTeam ? (
              <span className="team-card__badge">
                {isLeader ? 'You lead this team' : "You're a member"}
              </span>
            ) : null}
          </div>
          <h3 className="team-card__name">{team.name}</h3>
          <p className="team-card__title">{team.title}</p>
        </div>

        <div className="team-card__actions">
          {canEdit ? (
            <button
              className="button button--quiet team-card__action"
              type="button"
              onClick={onEdit}
            >
              Edit team
            </button>
          ) : null}
          {isOwnTeam ? (
            <Link
              className="button button--ghost team-card__action team-card__link"
              to={teamPath(team.eventId, team.id)}
              aria-label={`Open ${team.name} team workspace`}
            >
              Open team
            </Link>
          ) : null}
          {canJoin ? (
            <button
              className="button button--primary team-card__action"
              type="button"
              disabled={joining}
              onClick={() => onJoin(team.id)}
            >
              {joining ? 'Requesting…' : 'Request to join'}
            </button>
          ) : null}
        </div>
      </header>

      <p className="team-card__message">{team.additionalMessage}</p>

      <footer className="team-card__members">
        <div className="team-card__leader">
          <UserAvatar
            name={team.leader.name}
            image={team.leader.image}
            className="team-card__avatar team-card__avatar--leader"
          />
          <span className="team-card__person">
            <span className="team-card__person-name">{team.leader.name}</span>
            <span className="team-card__person-role">Leader</span>
          </span>
        </div>

        {team.members.length > 0 ? (
          <ul className="team-card__member-list" aria-label="Team members">
            {team.members.map((member) => (
              <li className="team-card__member" key={member.id}>
                <UserAvatar
                  name={member.name}
                  image={member.image}
                  className="team-card__avatar"
                />
                <span className="team-card__person-name">{member.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="team-card__open">Looking for members</p>
        )}
      </footer>
    </article>
  );
}
