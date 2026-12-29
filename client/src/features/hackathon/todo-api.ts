import { apiFetch } from '../../lib/api-client';

export type TodoPerson = {
  id: string;
  name: string;
  image: string | null;
};

export type TodoTask = {
  id: string;
  categoryId: string;
  title: string;
  description: string | null;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  order: number;
  createdAt: string;
  updatedAt: string;
  assignments: TodoPerson[];
};

export type TodoCategory = {
  id: string;
  teamId: string;
  name: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  tasks: TodoTask[];
};

export type CreateTodoCategoryInput = {
  name: string;
};

export type UpdateTodoCategoryInput = {
  name?: string;
};

export type CreateTodoTaskInput = {
  categoryId: string;
  title: string;
  description?: string;
};

export type UpdateTodoTaskInput = {
  title?: string;
  description?: string;
  status?: 'TODO' | 'IN_PROGRESS' | 'DONE';
};

export type AssignTodoTaskInput = {
  userId: string;
};

export const todoKeys = {
  all: ['team-todos'] as const,
  categories: (eventId: string, teamId: string) =>
    ['team-todos', eventId, teamId, 'categories'] as const,
  category: (eventId: string, teamId: string, categoryId: string) =>
    ['team-todos', eventId, teamId, 'category', categoryId] as const,
};

export function listCategories(
  eventId: string,
  teamId: string,
): Promise<TodoCategory[]> {
  return apiFetch<TodoCategory[]>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/categories`,
  );
}

export function listTasks(
  eventId: string,
  teamId: string,
): Promise<TodoCategory[]> {
  return apiFetch<TodoCategory[]>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos`,
  );
}

export function createCategory(
  eventId: string,
  teamId: string,
  input: CreateTodoCategoryInput,
): Promise<TodoCategory> {
  return apiFetch<TodoCategory>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/categories`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function updateCategory(
  eventId: string,
  teamId: string,
  categoryId: string,
  input: UpdateTodoCategoryInput,
): Promise<TodoCategory> {
  return apiFetch<TodoCategory>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function deleteCategory(
  eventId: string,
  teamId: string,
  categoryId: string,
): Promise<void> {
  return apiFetch<void>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function createTask(
  eventId: string,
  teamId: string,
  input: CreateTodoTaskInput,
): Promise<TodoTask> {
  return apiFetch<TodoTask>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function updateTask(
  eventId: string,
  teamId: string,
  taskId: string,
  input: UpdateTodoTaskInput,
): Promise<TodoTask> {
  return apiFetch<TodoTask>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function deleteTask(
  eventId: string,
  teamId: string,
  taskId: string,
): Promise<void> {
  return apiFetch<void>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function assignMember(
  eventId: string,
  teamId: string,
  taskId: string,
  input: AssignTodoTaskInput,
): Promise<TodoPerson> {
  return apiFetch<TodoPerson>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/${encodeURIComponent(taskId)}/assignments`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function unassignMember(
  eventId: string,
  teamId: string,
  taskId: string,
  userId: string,
): Promise<void> {
  return apiFetch<void>(
    `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/todos/${encodeURIComponent(taskId)}/assignments/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
    },
  );
}
