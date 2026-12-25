import { UserAvatar } from '../../components/UserAvatar';
import type { TeamDetail } from './team-api';

type TeamCardProps = {
  team: TeamDetail;
  /** True for the signed in caller's own approved team. */
  isOwnTeam: boolean;
  isLeader: boolean;
  /** Leader of a published event; completed events are read-only. */
  canEdit: boolean;
  /** Own team's single chat exists; approved members can open it any time. */
  canOpenChat: boolean;
  /** Published event's leader has not opened the team's chat channel yet. */
  canCreateChat: boolean;
  creatingChat: boolean;
  canJoin: boolean;
  joining: boolean;
  onJoin: (teamId: string) => void;
  onEdit: () => void;
  onOpenChat: () => void;
  onCreateChat: () => void;
};

/** One recruiting team as the event page lists it. */
export function TeamCard({
  team,
  isOwnTeam,
  isLeader,
  canEdit,
  canOpenChat,
  canCreateChat,
  creatingChat,
  canJoin,
  joining,
  onJoin,
  onEdit,
  onOpenChat,
  onCreateChat,
}: TeamCardProps) {
  return (
    <article
      className={
        isOwnTeam ? 'team-card team-card--own' : 'team-card'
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
          {canOpenChat ? (
            <button
              className="button button--ghost team-card__action"
              type="button"
              onClick={onOpenChat}
            >
              Open team chat
            </button>
          ) : null}
          {canCreateChat ? (
            <button
              className="button button--primary team-card__action"
              type="button"
              disabled={creatingChat}
              onClick={onCreateChat}
            >
              {creatingChat ? 'Creating chat…' : 'Create team chat'}
            </button>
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
