# 0007. Teams on a hackathon event

**Date**: 2026-12-24
**Status**: Implemented

## Summary

Accepted participants can start one team per event to recruit members, or request to join an
existing team. A team carries a name, a project title, and the additional message describing
what the team wants to build. The creator is automatically the approved leader; everyone else
joins as a member after the leader accepts their request. A participant with no team is simply
competing solo.

## Context

Events currently expose registration (`Applications`) and accepted participants
(`Participant`), but participants have no way to organise around a project idea. The event page
already lists accepted participants publicly and handles a signed in participant's application.
Teams need to sit beside that flow without changing how registration works.

## Decisions

- **Scope of membership**: one team membership or pending request per user per event, enforced
  by a unique `(eventId, userId)` constraint on `TeamMember`. A user can create or join teams in
  other events.
- **Eligibility**: only accepted participants (`Participant` row for the event) can create a
  team or request to join one. Creating, editing, and deciding requests are only open while the
  event is `PUBLISHED`.
- **Joining**: request and leader approval, not direct join. A request is a `TeamMember` row with
  `role = MEMBER` and `status = PENDING`. The leader accepts (`APPROVED`) or rejects (the pending
  row is deleted so the participant can try another team or create their own). Enqueuing the
  request also sends the leader a `team.joinRequested` notification whose `data` carries the
  requester's `userId` (plus `eventId`, `teamId`, and a deep `link`); notification failure is
  logged and never rolls back the stored request. Accepting or rejecting also notifies the
  requester (`team.requestAccepted` / `team.requestRejected`, with `eventId`, `teamId`,
  `requestId`, `userId`, `status`, and a link back to the event page); that notice is best
  effort too and never undoes the decision.
- **Visibility**: teams and project descriptions are public on `/hackathon` for published and
  completed events, like the participants list. Emails are never included.
- **Names**: unique per event, case-insensitive. The migration adds an expression unique index on
  `(eventId, lower(name))`; the service also checks before writing for a friendly `409`.
- **No member cap** in this pass, and **no explicit solo status**: having no team means solo.
- **Editing**: leader-only `PATCH /events/:eventId/teams/:teamId` with a partial body of
  `name`, `title`, and/or `additionalMessage`. `PUT` would force the whole resource and is
  unnecessary for a small edit form.

## Data model

| Model | Fields that matter | Rules |
|---|---|---|
| `Team` | `id`, `eventId`, `createdById`, `name`, `title`, `additionalMessage`, timestamps | Cascades with the event and the creator; unique `(eventId, name)` plus case-insensitive unique index; creator is the leader |
| `TeamMember` | `id`, `eventId`, `teamId`, `userId`, `role`, `status`, timestamps | `role` is `LEADER \| MEMBER`; `status` is `PENDING \| APPROVED`; unique `(eventId, userId)` and `(teamId, userId)`; cascades with event, team, and user |

Creating a team writes the `Team` and the creator's `LEADER`/`APPROVED` `TeamMember` in one
transaction. The leader also appears in the public member list through `Team.createdBy`, while
`members` reads approved `MEMBER` rows only.

## API surface

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/events/:eventId/teams` | GET | public | Teams of a public event: leader and approved members, no pending requests |
| `/events/:eventId/teams/mine` | GET | signed in | `{ team, pending }`; a leader's `team` includes `pendingRequests` |
| `/events/:eventId/teams` | POST | signed in accepted participant | Body `{ name, title, additionalMessage }`; `409` if already in/requested a team or duplicate name |
| `/events/:eventId/teams/:teamId` | PATCH | signed in team leader | Partial edit; `403` for non-leaders; `409` on duplicate name |
| `/events/:eventId/teams/:teamId/join` | POST | signed in accepted participant | Creates a `PENDING` membership row; `409` if already in/requested a team |
| `/events/:eventId/teams/:teamId/requests/:requestId` | PATCH | signed in team leader | Body `{ action: 'accept' \| 'reject' }`; accept approves, reject deletes the pending row |

## Client

- `HackathonDetailPage` renders `EventTeams` below the event story for public events. It reads
  the public participants list to know whether the signed in viewer is an accepted participant.
- The team section shows a **Create team to recruit members** button only when the viewer is
  accepted, the event is published, and they have neither a team nor a pending request.
- Team cards show the name, project title, description, leader, approved members, an
  **Edit team** button for the leader, and **Request to join** for eligible participants.
- `TeamFormDialog` is a native modal with react-hook-form validation for both create and edit.
- Leaders see a **Join requests** panel with Accept and Reject actions. Opening a
  `team.joinRequested` notice navigates to `/hackathon?id=...&teamId=...&userId=...`; the team
  section refetches if needed, scrolls the matching pending request into view, and flashes it
  with a highlight (static under reduced motion).
- All mutations use TanStack Query invalidation of `teamKeys` and push results to the global
  message queue; the section keeps its own loading, empty, error, pending, and retry states.
