# 0008. End-to-end encrypted team chat

**Date**: 2026-12-25
**Status**: Implemented

## Summary

Each team can have one encrypted chat channel, created by its leader. Approved team members read
and send messages while the event is `PUBLISHED`; after the event closes the channel is read-only.
There are no direct messages and no direct channels. Every message is encrypted in the sender's
browser and only ciphertext, IVs, and wrapped group keys are stored on the server. The existing
authenticated socket also carries a server heartbeat every 15 seconds and realtime chat events.

## Context

Teams already have a roster and leader-managed membership requests (spec 0007), and the portal
already keeps one authenticated socket per tab for notifications (spec 0006). Team members need a
private conversation that the API cannot read. The browser's built-in Web Crypto and IndexedDB
are enough for a group-key protocol, so no new client dependency is required.

## Decisions

- **One team channel only**: `ChatChannel.teamId` is unique, the service also checks for an
  existing channel for a friendly `409`, and the UI hides the create button once a channel exists.
  Only the team `LEADER` can create it and only while the event is `PUBLISHED`. There is no
  user-to-user or direct-channel API, model, or UI.
- **Who can read and write**: only `APPROVED` members of the team can read the channel state,
  publish a key epoch, or send a message. Reads stay open after the event closes so history remains
  available; new epochs and writes return `400` once the event is no longer `PUBLISHED`.
- **Device keys**: every browser profile generates an ECDH P-256 key pair. The private key's
  PKCS#8 bytes are stored in IndexedDB keyed by user id and re-imported as a non-extractable key
  for use; legacy stored `CryptoKey` records are accepted when valid, and an unreadable record is
  replaced with a fresh device. The private key never leaves the browser. The public JWK is
  registered with `POST /chat/devices` under a stable random device id, and a device's public key
  cannot be changed afterwards. Losing browser storage creates a new device id; old device rows
  stay registered and simply receive envelopes they can no longer open.
- **Group key epochs**: a client generates an extractable AES-256-GCM group key per epoch and wraps
  it once for every registered device of every approved team member. Each envelope uses ECDH +
  HKDF-SHA256 (context bound to channel, sender device, and recipient device) + AES-256-GCM with
  that same context as additional data. The server stores only the wrapped key and IV and checks
  that envelopes cover exactly the approved team's registered devices and include the creator's
  device. Any approved member can publish an epoch while the event is published.
- **New members get a fresh epoch**: an approved device with no usable key for the latest epoch
  creates the next epoch wrapped for all current devices when it opens the chat. Messages sent
  before that epoch stay under the older key and are intentionally not readable by the newcomer.
  Writes must use the latest epoch; a stale epoch answers `409` and the client refreshes once and
  retries with the new key.
- **Message encryption**: each message is AES-256-GCM encrypted with a random 96-bit IV. Additional
  data binds the channel id, epoch id, sender user id, and sender device id, so the server cannot
  move or re-attribute ciphertext without clients failing the tag check. The server stores and
  broadcasts only `{ id, channelId, senderId, senderDeviceId, epochId, iv, ciphertext, createdAt }`
  plus the public sender profile. `GET` returns the latest page of 25 messages plus a
  `nextCursor`; `GET .../messages` pages strictly older ciphertext with `before=<oldest id>`.
- **No new dependency**: the client uses `crypto.subtle` and IndexedDB. A browser without Web Crypto
  or secure-context storage gets a clear error instead of a plaintext fallback.
- **Heartbeat and presence**: the existing `NotificationsGateway` sends `heartbeat` with
  `{ at, intervalMs: 15000 }` immediately after an accepted socket joins its user room and every
  15 seconds afterwards; the client acknowledges each one with `heartbeat:ack`. An in-memory
  `PresenceService` map tracks each connected socket, its user's `online` state, and `lastSeenAt`:
  a user is online while at least one socket remains, heartbeat acknowledgements keep the socket
  fresh, a socket silent for 45 seconds is disconnected, and the final disconnect marks the user
  offline with `lastSeenAt` at the disconnect time. Approved teammates receive a
  `presence:snapshot` on connect and `presence:update` transitions on the shared socket; the
  timer is cleared on disconnect and module destroy. Chat messages and epochs are emitted through
  the same gateway to the `user:<id>` rooms of the current approved members, and the SPA shares
  one socket between notifications and chat.
- **GIF messages**: the composer has a GIPHY picker using `@giphy/js-fetch-api` with
  `VITE_GIPHY_API_KEY`, `pg-13` rating, and a “Powered by GIPHY” attribution. Selecting a GIF
  encrypts a `chat-gif:v1:` prefixed JSON descriptor (GIPHY id, media URL, dimensions, title)
  through the same AES-256-GCM message path; no server schema or route changes are needed.
  Decrypted GIF descriptors are validated before rendering: only HTTPS URLs on
  `media*.giphy.com/media/...` are accepted, images load lazily with `referrerPolicy="no-referrer"`,
  and inbox previews/toasts show `GIF`. GIF search and media loading happen directly between the
  browser and GIPHY; the API never sees the search query or chosen GIF. The picker loads the
  next page automatically from a sentinel observed inside the scrollable grid and only shows a
  loading/retry status at the end.
- **File attachments**: the composer has a "+" attachment menu split into two pickers:
  **Images** (JPEG, PNG, WebP, AVIF, GIF; up to 8 per message) and **Other files** (PDF, text,
  CSV, JSON, zip, office documents, audio, and video; up to 8 per message, 10 MB each). Both
  pickers accept multiple files. Picked images open a confirmation popup that previews the
  chosen thumbnails with **Cancel** and **Send**; nothing uploads until **Send**, and **Cancel**
  (or Escape/backdrop) discards the selection and revokes its object URLs. Other files upload
  immediately. Confirmed batches upload in one multipart request to
  `POST /events/:eventId/teams/:teamId/chat/attachments` with `images` and `files` fields. The
  server validates the uploader is an approved member, the event is `PUBLISHED`, the channel
  exists, and the declared MIME types are allowed (HTML, SVG, XML, and scripts are rejected
  because files are served from the API origin). Files land under
  `bucket/chat_attachments/` and are served at `/bucket/chat_attachments/`. The response returns
  grouped `{ images, files }` metadata (`path`, `name`, `type`, `size`). The client encrypts a
  `chat-files:v1:` prefixed JSON descriptor with the same image/file metadata and sends the
  stored paths as the message's `filePath` array, which is persisted in the `file_path` text
  array column of `ChatMessage`; multiple image uploads stay grouped in one message and render
  as a gallery (single image shown full, multiple images in a grid), while other files render as
  download links with name and size. Clicking a gallery thumbnail opens a modal image carousel
  for that message's images with previous/next controls, a position counter, ArrowLeft/ArrowRight
  keys, touch swipe, and Escape/backdrop close. Inbox previews and toasts summarize attachments (for
  example `2 photos` or `brief.pdf`). Decrypted attachment paths are validated to stay under
  `/bucket/chat_attachments/` before rendering.
- **Emoji**: the composer has a searchable, category-tabbed emoji panel that inserts Unicode
  emoji at the textarea cursor. Emoji travel as UTF-8 inside the encrypted message text; known
  `:shortcode:` tokens are decoded on send and when decrypting messages/reading cached
  transcripts, with unknown tokens left untouched. No server payload change is required.
- **Rate limiting**: all application routes share the global Arcjet fixed window of 100 requests
  per 60 seconds. `POST /events/:eventId/teams/:teamId/chat/messages` additionally carries a
  per-route rate limit of 5 messages per second (`WithArcjetRouteRateLimit('1s', 5)`), applied
  on top of the global window, so an active conversation can keep sending while staying bounded.
- **Message history starts at join time**: both `GET /chat/state` (via `getState`) and
  `GET /chat/messages` (via `listMessages`) filter ciphertext two ways:
  1. Only messages created at or after the caller's `TeamMember.createdAt` (join time) are
     returned, so a member who joins a team with existing history never sees pre-join messages.
  2. Only messages from epochs the caller's device has a key envelope for are returned, so a
     new device never sees "Encrypted with a key from before this device joined" bubbles for
     messages under epochs it cannot decrypt. Older epochs and envelopes remain in the database
     untouched; they simply aren't paginated to members who can't decrypt them.
- **Chat image**: a team's chat uses the team name for display. Team leaders can upload an
  avatar image (`POST /chat/avatar`). The avatar is stored under `bucket/avatar/` and served
  at `/bucket/avatar/`. In the UI, the chat header shows the uploaded avatar when present;
  otherwise it renders the first two capital letters of the team name as a fallback. The
  upload is leader-only and rate-limited to 5 requests per second.
- **Chat inbox and notices**: chat-only notices live in `ChatNotice`, separate from the normal
  `Notification` inbox and its localStorage keys. Opening a channel creates `CHANNEL_CREATED`
  notices for the other approved members. Accepting a join request for a team that already has a
  channel creates an `ADDED_TO_CHANNEL` notice for the new member, in addition to the normal
  approval notification; notice failures are logged and never roll back the channel or approval.
  Notices and their read marks are served by `/chat/*` routes and broadcast on `chat:notice` /
  `chat:noticeRead`.
- **Chat icon and popup windows**: the nav chat icon sits beside the notification bell and lists
  approved team chats with the latest message preview, unread count, and chat notices. A chat opens
  in a floating popup (default 840×560, capped to the viewport and also its minimum size) that can be dragged,
  resized, focused, and closed; a notice click marks it read and opens the popup at that default
  size. The chat list shows the latest unread message, or `4+ new messages` when four or more are
  waiting. Popups belong to the signed in account and are cleared when that account signs out or
  switches.
- **Team workspace page**: clicking a joined team card on `/hackathon` opens
  `/hackathon/team?id=<eventId>&teamId=<teamId>` (signed in only). The page shows the team dossier
  (title, description, event link, leader, approved roster, chat state, leader-only edit and join
  request decisions) beside the same inline `ChatConversation` used by popups, without the popup
  shell or close button. Only an approved member of that team may open it; pending requests and
  other teams get a clear status screen with a link back to the event. When the team has no chat
  channel yet, the page explains the state and shows **Create team chat** only to its leader while
  the event is `PUBLISHED`. No server route or storage change is needed: the page reuses
  `GET /events/:eventId/teams/mine` and the existing chat state/epochs/messages endpoints, so
  encryption, join-time filtering, presence, pagination, cache, optimistic sends, and rate limits
  stay exactly the same.
- **Nav quick-access team list**: signed in users see a **Teams** button in the nav bar beside
  Workspace. It opens a portal panel backed by `GET /teams/mine`, which returns the caller's
  approved teams across `PUBLISHED` and `COMPLETED` events (pending requests and hidden events are
  excluded) with each team's name, title, event title/status, caller role, and `chatChannelId`.
  Rows link to `/hackathon/team?id=<eventId>&teamId=<teamId>` and mark the current team; the panel
  fetches when opened and shows loading, empty, and retry states. Team mutations invalidate the
  shared team query prefix so the list refreshes after create, edit, join decisions, or chat
  creation.
- **Local cache**: decrypted messages and per-channel read markers are stored per account in
  `localStorage` under `team-chat:local:v1:<userId>` (latest 400 messages per channel). Fresh server
  pages are merged with older local messages by id and ordered by `(createdAt, id)`; a cached
  plaintext is retained when the current device cannot unlock that row. Read state persists across
  reloads, and the inbox preview decrypts the latest page without creating an epoch or marking the
  channel read.
- **Realtime toasts and sounds**: the notification toaster releases one visible item every 2
  seconds from a FIFO queue, while the global message toaster releases one every 0.5 seconds; an
  isolated arrival shows immediately. Only items actually shown start their lifetime and play
  sound: normal notifications use `notification_alert.wav`, while incoming chat events in the
  message toaster use `message_alert.wav`. Message alerts are spam-guarded: more than ten
  `message_alert.wav` plays inside a five-second burst window start a two-second silence during
  which the message alert does not play; once the timeout ends, alerts resume. `notification:new`
  feeds the notification toaster as before. `chat:message` from another member refreshes the
  inbox, resolves the channel and browser device, decrypts the latest page to queue a
  sender/team/text toast (falling back to a generic encrypted-message line when decryption is
  unavailable), and skips the sender's own echo; `chat:notice` queues a chat notice toast without
  touching the normal notification inbox. Mutation receipts share the message toaster queue but
  play no sound, and signing out or switching accounts clears waiting and visible toasts.
- **Trust boundary**: the server cannot read message plaintext or unwrapped group keys, but it does
  see channel membership, sender, device ids, timestamps, and public keys, and it serves those
  public keys. There is no out-of-band key verification or key transparency in this pass, so a
  malicious server could substitute device keys. This is an accepted hackathon tradeoff; the
  server also cannot prevent a compromised member browser from copying plaintext it can decrypt.

## Data model

| Model | Fields that matter | Rules |
|---|---|---|
| `ChatChannel` | `id`, unique `teamId`, `createdById`, `chatImage`?, timestamps | Cascades with team and creator; at most one per team. Chat display name is the team name; `chatImage` is an uploaded avatar URL. |
| `ChatDevice` | `id`, `userId`, `publicKeyJwk`, `createdAt`, `lastSeenAt` | Client-generated id; public P-256 JWK only; cascades with user |
| `ChatKeyEpoch` | `id`, `channelId`, `creatorUserId`, `creatorDeviceId`, `createdAt` | Cascades with channel, creator, and creator device; ordered newest first |
| `ChatKeyEnvelope` | `id`, `epochId`, `recipientUserId`, `recipientDeviceId`, `iv`, `ciphertext`, `createdAt` | Unique `(epochId, recipientDeviceId)`; cascades with epoch, recipient user, and device |
| `ChatMessage` | `id`, `channelId`, `senderId`, `senderDeviceId`, `epochId`, `iv`, `ciphertext`, `file_path` (`String[]`), `createdAt` | Cascades with channel, sender, device, and epoch; indexed by channel and time; `file_path` groups attachment paths for one message (including multiple images) |
| `ChatNotice` | `id`, `userId`, `channelId`, `actorId?`, `kind`, `message`, `read`, `createdAt` | Separate from `Notification`; cascades with receiver and channel, actor set null on delete |

Migrations: `20261225120000_add_team_chat`, `20261225150000_add_chat_notices`, `20261226000000_add_chat_channel_image`, `20270101120000_add_chat_message_file_path`.

## API surface

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/teams/mine` | GET | signed in | Approved teams across `PUBLISHED` and `COMPLETED` events with event title/status, caller role, and `chatChannelId`, newest membership first; backs the nav quick-access list |
| `/chat/devices` | POST | signed in | Body `{ id, publicKey: { kty: 'EC', crv: 'P-256', x, y } }`; idempotent refresh for the same user and key; `409` for another account or a changed key |
| `/chat/channels` | GET | signed in | Approved team chats for the caller with team/event titles, `canWrite`, and latest message metadata |
| `/chat/notices` | GET | signed in | Unread chat-only notices newest first plus `unreadCount` |
| `/chat/notices/:id/read` | PATCH | signed in | Mark one notice read; broadcasts `chat:noticeRead` with `{ ids, unreadCount }` |
| `/events/:eventId/teams/:teamId/chat` | POST | approved team leader | Creates the team's single channel while `PUBLISHED`; `403` for non-leaders, `409` if one exists |
| `/events/:eventId/teams/:teamId/chat?deviceId=...` | GET | approved team member | Channel, approved roster, active device public keys, epochs newest first, caller device's envelopes, the latest page of ciphertext messages (default 25), and `nextCursor`; `404` if no channel |
| `/events/:eventId/teams/:teamId/chat/messages?deviceId=...&before=<id>&limit=<1-50>` | GET | approved team member | Older ciphertext page strictly before the cursor message, returned chronologically with the next `nextCursor`; `400` for a cursor outside the channel |
| `/events/:eventId/teams/:teamId/chat/epochs` | POST | approved team member | Body `{ deviceId, envelopes: [{ recipientDeviceId, iv, ciphertext }] }`; must cover every registered device of the approved team and include the creator device |
| `/events/:eventId/teams/:teamId/chat/messages` | POST | approved team member | Body `{ deviceId, epochId, iv, ciphertext, filePath? }`; epoch must be the channel's latest and the sender device must have an envelope for it; `filePath` is an array of `/bucket/chat_attachments/...` paths (max 16); limited to 5 messages per second via `WithArcjetRouteRateLimit('1s', 5)`. |
| `/events/:eventId/teams/:teamId/chat/avatar` | POST | team leader | Multipart `image` field; uploads a chat avatar. Stored under `bucket/avatar/` and served at `/bucket/avatar/`. Limited to 5 requests per second via `WithArcjetRouteRateLimit('1s', 5)`. |
| `/events/:eventId/teams/:teamId/chat/attachments` | POST | approved team member | Multipart `images` (up to 8) and `files` (up to 8) fields; allowed types only, 10 MB per file; returns `{ images, files }` metadata stored under `bucket/chat_attachments/` and served at `/bucket/chat_attachments/`. |

Realtime events on the existing authenticated socket:

- `heartbeat` — `{ at, intervalMs }`, sent on connect and every 15 seconds; the client answers
  with `heartbeat:ack`.
- `presence:snapshot` — `{ users: [{ userId, online, lastSeenAt }] }` for approved teammates,
  sent to the connecting socket.
- `presence:update` — `{ userId, online, lastSeenAt }`, broadcast to approved teammates when a
  user comes online or loses their last socket.
- `chat:epoch` — the new epoch metadata, sent to every approved member's user room.
- `chat:message` — the stored ciphertext message shape, sent to every approved member's user room.
- `chat:notice` — a chat-only notice row, sent to its recipient's user room.
- `chat:noticeRead` — `{ ids, unreadCount }`, sent to the recipient's user room after a notice is read.

## Client

- `features/chat/` owns the typed API, Web Crypto helpers, IndexedDB device storage, TanStack
  Query chat hooks, the nav chat inbox (`ChatBell`), floating popup windows (`ChatPopup`,
  `ChatWindows`, Zustand window store), localStorage transcript/read cache, message transcript,
  composer, and styles.
- `lib/realtime-socket.ts` shares one authenticated socket across notifications and chat, exposes
  the latest heartbeat time through `useSyncExternalStore`, and reads a fresh access token on each
  reconnect attempt. `lib/toast-queue.ts` provides the shared FIFO gate (2 seconds for
  notifications, 0.5 seconds for messages), and `lib/alert-sounds.ts` plays the bundled WAV alerts
  from `/assets/sounds/` and enforces the message-alert spam timeout.
- A joined team card is a stretched link with **Open team** into `/hackathon/team`, while its
  **Edit team** button stays a separate control. The workspace page hosts the team dossier and
  inline conversation; its chat area shows **Create team chat** only for a published event's
  leader when `chatChannelId` is null, and once a channel exists it stays available for read-only
  history after the event closes.
- The nav **Teams** button (`TeamsNavButton`) opens the same teams across events as a compact
  switcher; it fetches `/teams/mine` on open, closes on outside click, Escape, or row selection,
  and keeps the panel in a portal so page stages cannot clip it.
- The chat icon shows unread chat channels/notices and opens a separate inbox listing chat notices
  and approved team chats. Rows decrypt the latest server page into the local cache on demand and
  show the latest unread message or `4+ new messages`; normal notifications never appear there.
  Clicking a row opens or focuses its popup; clicking a notice marks it read first.
- The conversation panel (in a popup or embedded on the team workspace page) shows a loading state while the device key registers and messages decrypt, an error
  state with retry when the device or chat cannot be unlocked, an empty state, locked placeholders
  for messages this device cannot decrypt, an `${onlineCount} online` / `Connecting…` header pill,
  and a read-only note with no composer once the event is closed. A member roster under the header
  shows each approved teammate with a green dot and `Online`, or a muted dot with
  `Last seen …` for offline members; message avatars get the same green online dot. The transcript
  loads the latest page first through an infinite query; scrolling to the top (or pressing **Load
  older messages**) fetches older pages by cursor, prepends them in order, and preserves the scroll
  position. The latest message marks the channel read locally. When a chat window opens, the
  transcript scrolls to the first unread message (the oldest message after the local read marker);
  if nothing is unread it scrolls to the bottom instead. A successful send clears the composer
  immediately; a failed send keeps the draft for retry. Sending shows an optimistic ghost message
  (lighter color, `Sending…` badge) in the transcript right away, like Messenger and Telegram; the
  ghost is replaced by the confirmed server message when it arrives, and removed if the send fails.
  Live incoming chat messages and chat notices also reach the global message toaster through
  `useChatInboxSocket`, with their decrypted text when available and the message alert sound when shown.
  The composer's "+" attachment menu offers **Images** and **Other files** pickers, both
  multi-select; picking images opens a preview popup with **Cancel** and **Send** buttons
  (Cancel/Escape discards the selection, Send uploads the batch), while picking other files
  uploads immediately. A confirmed batch sends one optimistic ghost message and renders image
  attachments grouped in a gallery (click a thumbnail to open its modal image carousel) while
  other files appear as file links. Attachment metadata,
  uploads, and rendered messages are cached with the transcript.

## Tests

- `src/chat/chat.service.spec.ts` covers device registration, leader-only single-channel creation,
  channel notices, approval-driven notices, the chat inbox list/read routes, approved-member reads,
  cursor pages and invalid cursors, epoch coverage, latest-epoch message writes, grouped
  attachment path validation/persistence, attachment uploads, closed-event writes, and broadcasts.
- `src/uploads/uploads.multer.spec.ts` and the upload config/service specs cover the
  `chat_attachments` bucket folder and image/other-file type filters for chat uploads.
- `src/notifications/notifications.gateway.spec.ts` covers the 15-second heartbeat lifecycle,
  heartbeat acknowledgement timeouts, presence snapshots and online/offline broadcasts, multiple
  sockets per user, unauthenticated socket rejection, and distinct user-room broadcasts.
- `src/teams/teams.service.spec.ts` covers the `chatChannelId` field on team detail responses and
  approval adding the member to an existing channel's chat notices without rolling back on failure.
