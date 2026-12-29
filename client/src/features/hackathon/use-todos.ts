import { pushMessage } from '../messages/message-store';
import {
  createCategory,
  createTask,
  deleteCategory,
  deleteTask,
  listCategories,
  todoKeys,
  updateCategory,
  updateTask,
  assignMember,
  unassignMember,
} from './todo-api';
import type {
  CreateTodoCategoryInput,
  CreateTodoTaskInput,
  UpdateTodoCategoryInput,
  UpdateTodoTaskInput,
} from './todo-api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authErrorMessage } from '../../lib/auth-error';

/** Every category of the team with its tasks and assignments. */
export function useTodoCategories(
  eventId: string,
  teamId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: todoKeys.categories(eventId, teamId),
    queryFn: () => listCategories(eventId, teamId),
    enabled: enabled && eventId.length > 0 && teamId.length > 0,
    retry: false,
    staleTime: 30_000,
  });
}

export function useCreateCategory(
  eventId: string,
  teamId: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateTodoCategoryInput) =>
      createCategory(eventId, teamId, input),
    onSuccess: (category) => {
      pushMessage({
        tone: 'success',
        title: 'Category created',
        body: `${category.name} is ready for tasks.`,
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not create category',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useUpdateCategory(
  eventId: string,
  teamId: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      categoryId,
      input,
    }: {
      categoryId: string;
      input: UpdateTodoCategoryInput;
    }) => updateCategory(eventId, teamId, categoryId, input),
    onSuccess: (category) => {
      pushMessage({
        tone: 'success',
        title: 'Category updated',
        body: `${category.name} was renamed.`,
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not update category',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useDeleteCategory(eventId: string, teamId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (categoryId: string) =>
      deleteCategory(eventId, teamId, categoryId),
    onSuccess: () => {
      pushMessage({
        tone: 'success',
        title: 'Category deleted',
        body: 'Its tasks were removed too.',
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not delete category',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useCreateTask(eventId: string, teamId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateTodoTaskInput) =>
      createTask(eventId, teamId, input),
    onSuccess: (task) => {
      pushMessage({
        tone: 'success',
        title: 'Task created',
        body: `${task.title} is in your backlog.`,
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not create task',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useUpdateTask(eventId: string, teamId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      taskId,
      input,
    }: {
      taskId: string;
      input: UpdateTodoTaskInput;
    }) => updateTask(eventId, teamId, taskId, input),
    onSuccess: (task) => {
      pushMessage({
        tone: 'success',
        title: 'Task updated',
        body: `${task.title} was saved.`,
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not update task',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useDeleteTask(eventId: string, teamId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (taskId: string) => deleteTask(eventId, teamId, taskId),
    onSuccess: () => {
      pushMessage({
        tone: 'success',
        title: 'Task deleted',
        body: 'The task was removed.',
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not delete task',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useAssignMember(eventId: string, teamId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      taskId,
      input,
    }: {
      taskId: string;
      input: { userId: string };
    }) => assignMember(eventId, teamId, taskId, input),
    onSuccess: () => {
      pushMessage({
        tone: 'success',
        title: 'Member assigned',
        body: "They're now responsible for this task.",
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not assign member',
        body: authErrorMessage(error),
      });
    },
  });
}

export function useUnassignMember(eventId: string, teamId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      taskId,
      userId,
    }: {
      taskId: string;
      userId: string;
    }) => unassignMember(eventId, teamId, taskId, userId),
    onSuccess: () => {
      pushMessage({
        tone: 'success',
        title: 'Assignment removed',
        body: "The member is no longer assigned to this task.",
      });
      void queryClient.invalidateQueries({
        queryKey: todoKeys.categories(eventId, teamId),
      });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not remove assignment',
        body: authErrorMessage(error),
      });
    },
  });
}
