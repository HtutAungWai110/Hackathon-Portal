/**
 * What travels through Redis, and what a transport actually hands to an SMTP
 * server. The job payload is deliberately raw: the worker renders it on every
 * attempt, so a template fix applies to queued mail as well.
 */
export type MailJobKind =
  | 'verification'
  | 'password-reset'
  | 'application-accepted'
  | 'application-rejected';

export interface MailJobData {
  readonly kind: MailJobKind;
  readonly to: string;
  /** The absolute link the mail points at, already on the SPA origin. */
  readonly url: string;
  /** The event's title, for the two application decision mails. */
  readonly eventTitle?: string;
  /** The organiser's note, only when an application was rejected with one. */
  readonly reason?: string;
}

export interface RenderedMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /** Kept alongside the body so the log transport can show just the link. */
  readonly url: string;
}
