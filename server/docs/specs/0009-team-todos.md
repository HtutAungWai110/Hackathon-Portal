# 0009. Team todos

**Date**: 2026-12-29
**Status**: Implemented

## Summary

Approved team members can see a todo board on the team workspace page: categories group tasks,
each task can be assigned to multiple team members, and task status cycles through TODO, IN_PROGRESS,
and DONE. The team leader manages categories (create, rename, delete), tasks (create, edit, delete),
and assignments (assign, unassign). Assigning a member sends them a `todo.assigned` notification
with a deep link back to the team page.

## Context

The team workspace page (`/hackathon/team?id=...&teamId=...`) already pairs the team dossier with
the end-to-end encrypted chat. A team needs a lightweight way to track what needs doing and who is
doing it without leaving that page. Categories are the top-level grouping, tasks live under a
category, and assignments connect a task to one or more approved team members.

## Decisions

- **Route surface**: all todo endpoints live under `/events/:eventId/teams/:teamId/todos/*`,
  alongside the existing team routes. Reading requires approved team membership; every write is
  leader-only. The service enforces both rules.
- **Category**: one row per team, with a unique name (case-insensitive), an order, and timestamps.
  Categories hold tasks. Deleting a category cascades to its tasks and assignments.
- **Task**: one row per category, with a title, optional description, a status enum
  (`TODO`/`IN_PROGRESS`/`DONE`), an order, and timestamps. Deleting a task removes its assignments.
- **Assignment**: a join table with a composite id `(taskId, userId)`, plus `assignedAt` and
  `assignedById` (who assigned it). A member is assigned to a task at most once; re-assigning is a
  no-op that returns the existing assignment.
- **Notifications**: assigning a member enqueues a `todo.assigned` notification via
  `NotificationsService`. The notification carries `eventId`, `teamId`, `taskId`, `categoryId`, and
  a `link` deep link to the team page. Delivery failures are logged without undoing the assignment.
- **Event lifecycle**: categories and tasks can only be created, edited, or deleted while the event
  is `PUBLISHED`. Reading works while the event is `PUBLISHED` or `COMPLETED` for approved members.
- **Client**: the todo board renders on the team workspace page below the chat and dossier. The
  leader sees create-category, new-task, rename, delete, assign, and unassign controls; members see
  read-only tasks with status toggles and their own assignments.

## API surface

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/events/:eventId/teams/:teamId/todos/categories` | approved team member | Categories with tasks and assignments |
| `POST` | `/events/:eventId/teams/:teamId/todos/categories` | team leader | Create a category |
| `PATCH` | `/events/:eventId/teams/:teamId/todos/categories/:categoryId` | team leader | Rename a category |
| `DELETE` | `/events/:eventId/teams/:teamId/todos/categories/:categoryId` | team leader | Delete a category and its tasks |
| `GET` | `/events/:eventId/teams/:teamId/todos` | approved team member | Tasks grouped by category |
| `POST` | `/events/:eventId/teams/:teamId/todos` | team leader | Create a task |
| `PATCH` | `/events/:eventId/teams/:teamId/todos/:taskId` | team leader | Update a task (title, description, status) |
| `DELETE` | `/events/:eventId/teams/:teamId/todos/:taskId` | team leader | Delete a task |
| `POST` | `/events/:eventId/teams/:teamId/todos/:taskId/assignments` | team leader | Assign a member to a task |
| `DELETE` | `/events/:eventId/teams/:teamId/todos/:taskId/assignments/:userId` | team leader | Unassign a member from a task |

## Data model

| Model | Meaning |
|-------|---------|
| `TodoCategory` | A labelled bucket of tasks for one team; `name`, `order`, timestamps |
| `TodoTask` | One task: `categoryId`, `title`, optional `description`, `status` enum, `order`, timestamps |
| `TodoAssignment` | One member on one task: composite id `(taskId, userId)`, `assignedAt`, `assignedById` |
| `TodoTaskStatus` | Enum: `TODO`, `IN_PROGRESS`, `DONE` |

## Prisma changes

- `TodoCategory`, `TodoTask`, `TodoAssignment`, `TodoTaskStatus` added to `schema.prisma`
- `Team.todoCategories` reverse relation
- `User.todoAssignments` (as assigner) and `User.assignedTodoTasks` (as assignee) reverse relations
- Migration `20261229144744_add_todo_models`

## Build plan

- [x] Schema, migration, generated client
- [x] `TodosService`, `TodosController`, `TodosModule`
- [x] DTOs: create/update category, create/update task, assign task
- [x] Leader-only enforcement for all writes; approved-member enforcement for reads
- [x] `todo.assigned` notification on assignment
- [x] Client: API module, TanStack Query hooks, UI components, integration into `TeamPage`
- [x] Server tests: 15 unit tests for `TodosService`
- [x] Client lint, build; Server lint, build, tests

Code in `src/todos/`, `client/src/features/hackathon/todo-*`, `client/src/features/hackathon/Todo*.tsx`, `server/prisma/schema.prisma`.

## Related

- Spec 0007 in `docs/specs/0007-teams.md` (team membership and requests)
- `README.md` API surface and data model tables
