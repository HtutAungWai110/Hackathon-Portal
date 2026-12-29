export const HACKATHON_PATH = '/hackathon';
export const YOUR_APPLICATION_PATH = '/hackathon/your-application';
export const TEAM_PATH = '/hackathon/team';

/**
 * The public detail page's address. The id travels as a query parameter rather
 * than a path segment, so the page can render its own "no event selected"
 * state instead of the router falling through to a 404.
 */
export function hackathonPath(id: string): string {
  return `${HACKATHON_PATH}?id=${encodeURIComponent(id)}`;
}

export function yourApplicationPath(id: string): string {
  return `${YOUR_APPLICATION_PATH}?id=${encodeURIComponent(id)}`;
}

/** The dedicated workspace for one joined team of one event. */
export function teamPath(eventId: string, teamId: string): string {
  return `${TEAM_PATH}?id=${encodeURIComponent(eventId)}&teamId=${encodeURIComponent(teamId)}`;
}
