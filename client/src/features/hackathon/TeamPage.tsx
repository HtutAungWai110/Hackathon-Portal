import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AppNav } from '../../components/AppNav';
import { StatusScreen } from '../../components/StatusScreen';
import { authErrorMessage } from '../../lib/auth-error';
import { useSession } from '../auth/session';
import { ChatConversation } from '../chat/ChatConversation';
import { useCreateTeamChat } from '../chat/use-chat';
import '../chat/chat.css';
import { TeamDetails } from './TeamDetails';
import { TeamFormDialog } from './TeamFormDialog';
import { TeamJoinRequests } from './TeamJoinRequests';
import type { TeamInput } from './team-api';
import {
  useTodoCategories,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useCreateTask,
  useUpdateTask,
  useDeleteTask,
  useAssignMember,
  useUnassignMember,
} from './use-todos';
import { TodoAnalytics } from './TodoAnalytics';
import { TodoCategory } from './TodoCategory';
import { TodoCategoryDialog } from './TodoCategoryDialog';
import { hackathonPath, teamPath } from './paths';
import { useHackathon } from './use-hackathon';
import { useMyTeam, useUpdateTeam } from './use-teams';
import './hackathon.css';

/**
 * The dedicated workspace for a joined team. It pairs the existing
 * end-to-end encrypted conversation with the team dossier, so approved members
 * read and send in the same frame without leaving the team page. The chat
 * still mounts the same device key, socket subscription, and local cache as a
 * floating popup; only the shell around it differs.
 */
export function TeamPage() {
  const [search] = useSearchParams();
  const eventId = (search.get('id') ?? '').trim();
  const teamId = (search.get('teamId') ?? '').trim();
  const focusedCategoryId = (search.get('categoryId') ?? '').trim() || null;
  const focusedTaskId = (search.get('taskId') ?? '').trim() || null;
  const session = useSession();
  const userId = session.data?.user.id ?? null;
  const isAdmin = session.data?.user.role === 'admin';
  const event = useHackathon(eventId, {
    admin: isAdmin,
    enabled: session.isFetched && eventId.length > 0,
  });
  const mine = useMyTeam(eventId, userId);
  const createChat = useCreateTeamChat(eventId);
  const eventTitle = event.data?.title ?? 'this event';
  const updateTeam = useUpdateTeam(eventId, eventTitle);
  const [editOpen, setEditOpen] = useState(false);
  const titleId = useId();
  const eventBack = hackathonPath(eventId);

  // Todo hooks are called unconditionally so React's rules of hooks are
  // satisfied. They only fetch when eventId and teamId are present.
  const categories = useTodoCategories(eventId, teamId, true);
  const createCategory = useCreateCategory(eventId, teamId);
  const updateCategory = useUpdateCategory(eventId, teamId);
  const deleteCategory = useDeleteCategory(eventId, teamId);
  const createTask = useCreateTask(eventId, teamId);
  const updateTask = useUpdateTask(eventId, teamId);
  const deleteTask = useDeleteTask(eventId, teamId);
  const assignMember = useAssignMember(eventId, teamId);
  const unassignMember = useUnassignMember(eventId, teamId);

  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categoryDialogMode, setCategoryDialogMode] = useState<'create' | 'edit'>('create');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const focusedTodoRef = useRef<string | null>(null);

  // A todo.assigned notification links back with categoryId/taskId. Once the
  // board is rendered, bring the referenced task into view.
  useEffect(() => {
    if (!categories.isSuccess || categories.data === undefined) {
      return;
    }
    if (focusedCategoryId === null && focusedTaskId === null) {
      return;
    }
    const focusKey = `${focusedCategoryId ?? ''}:${focusedTaskId ?? ''}`;
    if (focusedTodoRef.current === focusKey) {
      return;
    }
    const taskElement =
      focusedTaskId === null
        ? null
        : document.getElementById(`todo-task-${focusedTaskId}`);
    const categoryElement =
      focusedCategoryId === null
        ? null
        : document.getElementById(`todo-category-${focusedCategoryId}`);
    const target = taskElement ?? categoryElement;
    if (target === null) {
      return;
    }
    focusedTodoRef.current = focusKey;
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [
    categories.isSuccess,
    categories.data,
    focusedCategoryId,
    focusedTaskId,
  ]);

  const anySubmitting =
    createCategory.isPending ||
    updateCategory.isPending ||
    deleteCategory.isPending ||
    createTask.isPending ||
    updateTask.isPending ||
    deleteTask.isPending ||
    assignMember.isPending ||
    unassignMember.isPending;
  const anyError =
    createCategory.error ??
    updateCategory.error ??
    deleteCategory.error ??
    createTask.error ??
    updateTask.error ??
    deleteTask.error ??
    assignMember.error ??
    unassignMember.error ??
    null;
  const anyErrorMessage = anyError !== null ? authErrorMessage(anyError) : null;

  function openCategoryDialog(mode: 'create' | 'edit', categoryId: string | null = null) {
    setCategoryDialogMode(mode);
    setEditingCategoryId(categoryId);
    setCategoryDialogOpen(true);
  }

  function closeCategoryDialog() {
    if (createCategory.isPending || updateCategory.isPending || deleteCategory.isPending) {
      return;
    }
    setCategoryDialogOpen(false);
    setEditingCategoryId(null);
  }

  async function submitCategory(name: string) {
    if (categoryDialogMode === 'create') {
      await createCategory.mutateAsync({ name });
    } else if (editingCategoryId !== null) {
      await updateCategory.mutateAsync({ categoryId: editingCategoryId, input: { name } });
    }
    setCategoryDialogOpen(false);
    setEditingCategoryId(null);
  }

  async function handleCreateTask(categoryId: string, title: string, description?: string) {
    await createTask.mutateAsync({ categoryId, title, description });
  }

  async function handleUpdateTask(
    taskId: string,
    input: { title?: string; description?: string; status?: 'TODO' | 'IN_PROGRESS' | 'DONE' },
  ) {
    await updateTask.mutateAsync({ taskId, input });
  }

  async function handleDeleteTask(taskId: string) {
    await deleteTask.mutateAsync(taskId);
  }

  async function handleAssignMember(taskId: string, userId: string) {
    await assignMember.mutateAsync({ taskId, input: { userId } });
  }

  async function handleUnassignMember(taskId: string, userId: string) {
    await unassignMember.mutateAsync({ taskId, userId });
  }

  async function handleDeleteCategory(categoryId: string) {
    await deleteCategory.mutateAsync(categoryId);
  }

  if (eventId.length === 0 || teamId.length === 0) {
    return (
      <StatusScreen
        title="No team selected"
        description="Open a joined team from the event page."
        action={
          <Link
            className="button button--primary"
            to={eventId.length > 0 ? eventBack : '/'}
          >
            {eventId.length > 0 ? 'Back to event' : 'Go to the workspace'}
          </Link>
        }
      />
    );
  }

  if (event.error !== null) {
    return (
      <StatusScreen
        title="The event could not be loaded"
        description={authErrorMessage(event.error)}
        action={
          <div className="flex flex-wrap gap-3">
            <button
              className="button button--primary"
              type="button"
              onClick={() => void event.refetch()}
            >
              Try again
            </button>
            <Link className="button button--ghost" to="/">
              Back to workspace
            </Link>
          </div>
        }
      />
    );
  }

  if (mine.error !== null) {
    return (
      <StatusScreen
        title="The team could not be loaded"
        description={authErrorMessage(mine.error)}
        action={
          <div className="flex flex-wrap gap-3">
            <button
              className="button button--primary"
              type="button"
              onClick={() => void mine.refetch()}
            >
              Try again
            </button>
            <Link className="button button--ghost" to={eventBack}>
              Back to event
            </Link>
          </div>
        }
      />
    );
  }

  if (event.isPending || mine.isPending) {
    return <StatusScreen busy title="Loading your team" />;
  }

  const eventData = event.data;
  if (eventData === undefined) {
    return <StatusScreen busy title="Loading your team" />;
  }

  if (userId === null) {
    return (
      <StatusScreen
        title="Sign in required"
        description="Team chat needs a signed in account."
        action={
          <Link className="button button--primary" to="/login">
            Sign in
          </Link>
        }
      />
    );
  }

  const myTeam = mine.data?.team ?? null;
  const pending = mine.data?.pending ?? null;

  if (myTeam === null) {
    if (pending !== null && pending.teamId === teamId) {
      return (
        <StatusScreen
          title="Request still pending"
          description={`Your request to join ${pending.teamName} is waiting for the team leader.`}
          action={
            <Link className="button button--primary" to={eventBack}>
              Back to event
            </Link>
          }
        />
      );
    }
    return (
      <StatusScreen
        title="Team not joined"
        description="Only approved members can open a team workspace. Join the team from the event page."
        action={
          <Link className="button button--primary" to={eventBack}>
            Back to event
          </Link>
        }
      />
    );
  }

  if (myTeam.id !== teamId) {
    return (
      <StatusScreen
        title="This is not your team"
        description={`You belong to ${myTeam.name} for ${eventData.title}.`}
        action={
          <div className="flex flex-wrap gap-3">
            <Link
              className="button button--primary"
              to={teamPath(eventId, myTeam.id)}
            >
              Open {myTeam.name}
            </Link>
            <Link className="button button--ghost" to={eventBack}>
              Back to event
            </Link>
          </div>
        }
      />
    );
  }

  const isLeader = myTeam.leader.id === userId;
  const canWrite = eventData.status === 'PUBLISHED';
  const canEdit = canWrite && isLeader;
  // The leader holds an approved TeamMember row too and can be assigned work.
  const assignableMembers = [
    myTeam.leader,
    ...myTeam.members.filter((member) => member.id !== myTeam.leader.id),
  ];
  const initialValues: TeamInput = {
    name: myTeam.name,
    title: myTeam.title,
    additionalMessage: myTeam.additionalMessage,
  };

  function openEdit() {
    updateTeam.reset();
    setEditOpen(true);
  }

  function closeEdit() {
    if (updateTeam.isPending) {
      return;
    }
    updateTeam.reset();
    setEditOpen(false);
  }

  async function submitTeam(values: TeamInput) {
    await updateTeam.mutateAsync({ teamId, input: values });
    setEditOpen(false);
  }

  return (
    <div className="hackathon team-page">
      <section className="hackathon-stage team-page__stage">
        <AppNav />
        <div className="hackathon-stage__inner">
          <p className="hackathon-eyebrow">Team workspace</p>
          <h1 className="hackathon-title">{myTeam.name}</h1>
          <p className="hackathon-lede">
            {eventData.title} ·{' '}
            {isLeader ? 'You lead this team' : 'You are a member'}
            {eventData.status === 'COMPLETED' ? ' · Event closed' : ''}
          </p>
          <div className="hackathon-stage__actions">
            <Link className="button button--ghost" to={eventBack}>
              Back to event
            </Link>
          </div>
        </div>
      </section>

      <main className="hackathon-main team-page__main">
        <section className="team-page__top" aria-label="Team tasks and details">
          <div className="team-page__top-inner">
            {categories.isFetched && categories.data !== undefined && (
              <div className="team-page__todos-column" aria-label="Team tasks">
                <section className="team-page__todos">
                  <div className="team-page__todos-inner">
                    <div className="team-page__todos-head">
                      <p className="hackathon-eyebrow">Team tasks</p>
                      <h2 className="team-page__todos-title">To do</h2>
                      {isLeader && canWrite ? (
                        <button
                          className="button button--primary team-page__todos-new-category"
                          type="button"
                          onClick={() => openCategoryDialog('create')}
                          disabled={anySubmitting}
                        >
                          + New category
                        </button>
                      ) : null}
                    </div>

                    <TodoAnalytics categories={categories.data} />

                    {categories.data.length > 0 ? (
                      <ul className="team-page__todos-list">
                        {categories.data.map((category) => (
                          <li key={category.id}>
                            <TodoCategory
                              category={category}
                              teamMembers={assignableMembers}
                              viewerId={userId}
                              isLeader={isLeader}
                              highlightedTaskId={focusedTaskId}
                              onCreateTask={handleCreateTask}
                              onUpdateTask={handleUpdateTask}
                              onDeleteTask={handleDeleteTask}
                              onAssignMember={handleAssignMember}
                              onUnassignMember={handleUnassignMember}
                              onDeleteCategory={() => handleDeleteCategory(category.id)}
                              submitting={anySubmitting}
                              error={anyErrorMessage}
                            />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="team-page__todos-empty">
                        {isLeader && canWrite ? (
                          <>
                            <p className="team-page__todos-empty-copy">
                              No categories yet. Create one to start assigning tasks.
                            </p>
                            <button
                              className="button button--primary"
                              type="button"
                              onClick={() => openCategoryDialog('create')}
                              disabled={anySubmitting}
                            >
                              Create category
                            </button>
                          </>
                        ) : (
                          <p className="team-page__todos-empty-copy">
                            No tasks yet. Ask your team leader to set some up.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}

            <div className="team-page__details-column" aria-label="Team details">
              <TeamDetails
                team={myTeam}
                status={eventData.status}
                eventTitle={eventData.title}
                viewerId={userId}
                isLeader={isLeader}
                canEdit={canEdit}
                onEdit={openEdit}
              />
              {isLeader &&
              eventData.status === 'PUBLISHED' &&
              myTeam.pendingRequests.length > 0 ? (
                <TeamJoinRequests
                  eventId={eventId}
                  teamId={myTeam.id}
                  requests={myTeam.pendingRequests}
                />
              ) : null}
            </div>
          </div>
        </section>

        <section className="team-page__chat-section" aria-label="Team chat">
          {myTeam.chatChannelId !== null ? (
            <div className="team-page__chat-frame">
              <ChatConversation
                titleId={titleId}
                eventId={eventId}
                teamId={myTeam.id}
                teamName={myTeam.name}
                channelId={myTeam.chatChannelId}
                userId={userId}
                canWrite={canWrite}
                autoFocusComposer={false}
              />
            </div>
          ) : (
            <div className="team-page__chat-frame team-page__chat-frame--empty">
              <div className="team-page__chat-empty">
                <p className="hackathon-eyebrow">Team chat</p>
                <h2 className="team-page__chat-title">
                  {canEdit
                    ? 'Open your team chat'
                    : 'Team chat is not open yet'}
                </h2>
                <p className="team-page__chat-copy">
                  Every approved member gets the same end-to-end encrypted
                  conversation. Messages are encrypted in this browser; the
                  server only stores ciphertext.
                </p>
                {eventData.status !== 'PUBLISHED' ? (
                  <p className="team-page__chat-note">
                    This event has closed. A team chat can only be opened
                    while the event is published.
                  </p>
                ) : canEdit ? (
                  <>
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={createChat.isPending}
                      onClick={() => {
                        createChat.mutate({
                          teamId: myTeam.id,
                          teamName: myTeam.name,
                        });
                      }}
                    >
                      {createChat.isPending
                        ? 'Creating chat…'
                        : 'Create team chat'}
                    </button>
                    {createChat.error !== null ? (
                      <p
                        className="alert team-page__chat-alert"
                        role="alert"
                      >
                        {authErrorMessage(createChat.error)}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="team-page__chat-note">
                    Only the team leader can open the team chat. Once it
                    exists, it will appear here for every approved member.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <TeamFormDialog
        open={editOpen}
        mode="edit"
        initialValues={initialValues}
        submitting={updateTeam.isPending}
        error={
          updateTeam.error !== null
            ? authErrorMessage(updateTeam.error)
            : null
        }
        onCancel={closeEdit}
        onSubmit={submitTeam}
      />

      <TodoCategoryDialog
        open={categoryDialogOpen}
        mode={categoryDialogMode}
        initialName={
          editingCategoryId === null
            ? ''
            : categories.data?.find((c) => c.id === editingCategoryId)?.name ?? ''
        }
        submitting={createCategory.isPending || updateCategory.isPending}
        error={
          createCategory.error !== null
            ? authErrorMessage(createCategory.error)
            : updateCategory.error !== null
              ? authErrorMessage(updateCategory.error)
              : null
        }
        onCancel={closeCategoryDialog}
        onSubmit={submitCategory}
      />
    </div>
  );
}


