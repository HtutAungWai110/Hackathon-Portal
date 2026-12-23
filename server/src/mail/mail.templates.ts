import type { MailJobData, RenderedMail } from './mail.types.js';

/**
 * The SPA's design tokens (`client/src/index.css`), repeated as hex because a
 * mail client has no stylesheet to inherit from. The identity is the same: a
 * near-black board, hard edges, and one electric accent doing the pointing.
 * Acid lime means accepted, alarm pink means rejected, cyan is everything
 * neutral. Keep these in step with the client tokens by hand.
 */
const THEME = {
  ink: '#06080a',
  card: '#0e1419',
  body: '#d3e8ee',
  chalk: '#eefcff',
  muted: '#8aa3ad',
  signal: '#29f0ff',
  signalSoft: '#0b2b33',
  success: '#c8ff4d',
  successSoft: '#1b2410',
  danger: '#ff4d7a',
  dangerSoft: '#2a0d16',
} as const;

interface MailContent {
  readonly subject: string;
  readonly heading: string;
  /** Plain text paragraphs, escaped when they reach the HTML body. */
  readonly paragraphs: readonly string[];
  readonly action: string;
  readonly footnote: string;
  /** The one colour that points, and the soft tint that sits behind it. */
  readonly accent: string;
  readonly soft: string;
  /** A quoted block under the copy; the organiser's reason on a rejection. */
  readonly detail?: { readonly label: string; readonly value: string };
}

const HTML_ESCAPES = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
]);

/**
 * URLs carry query strings, so an unescaped `&` inside `href` would be read as
 * a second entity by some clients and break the link. Everything that reaches
 * the HTML template goes through here, including values that came from config.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    return HTML_ESCAPES.get(character) ?? character;
  });
}

/** One place for the copy, so every kind reads the same in text and HTML. */
function contentFor(data: MailJobData, brand: string): MailContent {
  switch (data.kind) {
    case 'verification':
      return {
        subject: `Confirm your email for ${brand}`,
        heading: 'Confirm your email',
        paragraphs: [
          `Use the link below to finish setting up your ${brand} account.`,
        ],
        action: 'Confirm email',
        footnote:
          'If you did not create an account, ignore this email. Nothing happens until the link is used.',
        accent: THEME.signal,
        soft: THEME.signalSoft,
      };

    case 'password-reset':
      return {
        subject: `Reset your ${brand} password`,
        heading: 'Reset your password',
        paragraphs: [
          `Someone asked to reset the password for your ${brand} account.`,
        ],
        action: 'Choose a new password',
        footnote:
          'If this was not you, ignore this email. Your password stays the same until the link is used.',
        accent: THEME.signal,
        soft: THEME.signalSoft,
      };

    case 'application-accepted':
      return {
        subject: `You're in: ${eventTitleOf(data, brand)} accepted your application`,
        heading: "You've been selected",
        paragraphs: [
          `Good news: the organiser accepted your application for ${eventTitleOf(data, brand)}. Your place is confirmed.`,
          'The event page has the schedule and everything else you need before it starts.',
        ],
        action: 'View your application',
        footnote:
          'This decision is also in your notifications, and Your application keeps it on record.',
        accent: THEME.success,
        soft: THEME.successSoft,
      };

    case 'application-rejected': {
      const reason = data.reason?.trim() ?? '';
      return {
        subject: `An update on your application to ${eventTitleOf(data, brand)}`,
        heading: 'Not selected this time',
        paragraphs: [
          `The organiser reviewed your application for ${eventTitleOf(data, brand)} and did not select it.`,
          'Your application stays on your account, and the event page shows whether it is still open to new applications.',
        ],
        action: 'View your application',
        footnote:
          'This decision is also in your notifications. If you think it was a mistake, contact the organiser.',
        accent: THEME.danger,
        soft: THEME.dangerSoft,
        ...(reason.length > 0
          ? { detail: { label: 'Reason from the organiser', value: reason } }
          : {}),
      };
    }
  }
}

/** The event title when the job carries one, otherwise the brand. */
function eventTitleOf(data: MailJobData, brand: string): string {
  const title = data.eventTitle?.trim() ?? '';
  return title.length > 0 ? title : brand;
}

function detailHtml(
  detail: NonNullable<MailContent['detail']>,
  accent: string,
  soft: string,
): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-left:3px solid ${accent};background:${soft};">
            <tr>
              <td style="padding:12px 14px;">
                <p style="margin:0 0 4px;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:${accent};">${escapeHtml(detail.label)}</p>
                <p style="margin:0;font-size:13px;line-height:1.6;color:${THEME.chalk};white-space:pre-wrap;">${escapeHtml(detail.value)}</p>
              </td>
            </tr>
          </table>`;
}

/**
 * Rendering lives in one function so the worker and the tests see the same
 * copy. Every body says the same thing twice: a button and the raw link,
 * because a plain-text reader has no button.
 */
export function renderMail(data: MailJobData, brand: string): RenderedMail {
  const content = contentFor(data, brand);
  const safeBrand = escapeHtml(brand);
  const safeUrl = escapeHtml(data.url);
  const paragraphsHtml = content.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:${THEME.body};">${escapeHtml(paragraph)}</p>`,
    )
    .join('\n          ');
  const detail =
    content.detail === undefined
      ? ''
      : detailHtml(content.detail, content.accent, content.soft);

  const text = [
    content.heading,
    '',
    ...content.paragraphs.flatMap((paragraph) => [paragraph, '']),
    ...(content.detail === undefined
      ? []
      : [`${content.detail.label}:`, content.detail.value, '']),
    data.url,
    '',
    content.footnote,
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:${THEME.ink};color:${THEME.body};font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;border:3px solid ${content.accent};background:${THEME.card};">
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:${content.accent};">${safeBrand}</p>
          <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:${THEME.chalk};">${escapeHtml(content.heading)}</h1>
          ${paragraphsHtml}
          ${detail}
          <p style="margin:0 0 20px;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 18px;border:2px solid ${THEME.ink};background:${content.accent};color:${THEME.ink};font-size:14px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;text-decoration:none;">${escapeHtml(content.action)}</a>
          </p>
          <p style="margin:0 0 16px;font-size:12px;line-height:1.6;color:${THEME.muted};word-break:break-all;">If the button does not work, open this link:<br>${safeUrl}</p>
          <p style="margin:0;font-size:11px;line-height:1.6;color:${THEME.muted};">${escapeHtml(content.footnote)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    to: data.to,
    subject: content.subject,
    text,
    html,
    url: data.url,
  };
}
