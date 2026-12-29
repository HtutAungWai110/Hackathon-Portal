import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { UsersIcon } from 'lucide-react';
import { authErrorMessage } from '../../lib/auth-error';
import { TEAM_PATH, teamPath } from './paths';
import { useMyTeams } from './use-teams';
import './TeamsNavButton.css';

type TeamsNavButtonProps = {
  userId: string;
};

type MenuPosition = {
  top: number;
  left: number;
};

const MENU_GAP = 8;
const MENU_MAX_WIDTH = 360;

/**
 * Quick access to every approved team workspace. The menu is anchored in a
 * portal like the chat bell so stage stacking contexts cannot clip it. It
 * only fetches when opened; team mutations invalidate the shared team prefix.
 */
export function TeamsNavButton({ userId }: TeamsNavButtonProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const teamsQuery = useMyTeams(userId, open);
  const teams = teamsQuery.data ?? [];
  const isTeamRoute = location.pathname === TEAM_PATH;
  const currentTeamId = isTeamRoute
    ? new URLSearchParams(location.search).get('teamId')
    : null;
  const highlighted = open || isTeamRoute;

  function close(): void {
    setOpen(false);
  }

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const button = buttonRef.current;
    if (button === null) {
      return;
    }

    function updatePosition(): void {
      if (button === null) {
        return;
      }
      const rect = button.getBoundingClientRect();
      const width = Math.min(MENU_MAX_WIDTH, window.innerWidth - MENU_GAP * 2);
      setPosition({
        top: rect.bottom + MENU_GAP,
        left: Math.max(
          MENU_GAP,
          Math.min(rect.left, window.innerWidth - width - MENU_GAP),
        ),
      });
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (
        panelRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className="teams-nav">
      <button
        ref={buttonRef}
        className={
          highlighted
            ? 'app-nav__link teams-nav__button app-nav__link--active'
            : 'app-nav__link teams-nav__button'
        }
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (open) {
            close();
          } else {
            setOpen(true);
          }
        }}
      >
        <UsersIcon className="teams-nav__icon" aria-hidden="true" />
        <span>Teams</span>
      </button>

      {open && position !== null
        ? createPortal(
            <div
              ref={panelRef}
              className="teams-nav__menu"
              role="dialog"
              aria-label="Your teams"
              style={{ top: position.top, left: position.left }}
            >
              <div className="teams-nav__head">
                <p className="teams-nav__label">Your teams</p>
                {!teamsQuery.isPending &&
                teamsQuery.error === null &&
                teams.length > 0 ? (
                  <span className="teams-nav__count" aria-hidden="true">
                    {teams.length}
                  </span>
                ) : null}
              </div>

              {teamsQuery.error !== null ? (
                <div className="teams-nav__error" role="alert">
                  <p>{authErrorMessage(teamsQuery.error)}</p>
                  <button
                    className="teams-nav__retry"
                    type="button"
                    onClick={() => void teamsQuery.refetch()}
                  >
                    Try again
                  </button>
                </div>
              ) : teamsQuery.isPending ? (
                <p className="teams-nav__empty" role="status">
                  Loading your teams…
                </p>
              ) : teams.length === 0 ? (
                <div className="teams-nav__empty">
                  <p>No joined teams yet.</p>
                  <p>
                    Create or join a team from an event page to open its
                    workspace here.
                  </p>
                  <Link
                    className="teams-nav__browse"
                    to="/"
                    onClick={close}
                  >
                    Browse events
                  </Link>
                </div>
              ) : (
                <ul className="teams-nav__items">
                  {teams.map((team) => {
                    const isCurrent = currentTeamId === team.id;
                    return (
                      <li key={`${team.eventId}:${team.id}`}>
                        <Link
                          className={
                            isCurrent
                              ? 'teams-nav__row teams-nav__row--current'
                              : 'teams-nav__row'
                          }
                          to={teamPath(team.eventId, team.id)}
                          aria-current={isCurrent ? 'page' : undefined}
                          onClick={close}
                        >
                          <span className="teams-nav__row-top">
                            <span className="teams-nav__team">{team.name}</span>
                            <span className="teams-nav__role">
                              {team.role === 'LEADER' ? 'Leader' : 'Member'}
                            </span>
                          </span>
                          <span className="teams-nav__event">
                            {team.eventTitle}
                          </span>
                          <span className="teams-nav__title">
                            {team.title}
                          </span>
                          <span className="teams-nav__status">
                            {team.eventStatus === 'COMPLETED'
                              ? 'Event closed · Read-only history'
                              : team.chatChannelId === null
                                ? 'Chat not opened yet'
                                : 'Encrypted chat open'}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
