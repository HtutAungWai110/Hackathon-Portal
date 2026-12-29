import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TodoTaskStatus } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AssignTodoTaskDto } from './dto/assign-todo-task.dto.js';
import type { CreateTodoCategoryDto } from './dto/create-todo-category.dto.js';
import type { CreateTodoTaskDto } from './dto/create-todo-task.dto.js';
import type { UpdateTodoCategoryDto } from './dto/update-todo-category.dto.js';
import type { UpdateTodoTaskDto } from './dto/update-todo-task.dto.js';

/** A team member as todo endpoints expose them. */
export type TodoPerson = {
  id: string;
  name: string;
  image: string | null;
};

/** One task with the members currently assigned to it. */
export type TodoTaskWithAssignments = {
  id: string;
  categoryId: string;
  title: string;
  description: string | null;
  status: TodoTaskStatus;
  order: number;
  createdAt: Date;
  updatedAt: Date;
  assignments: TodoPerson[];
};

/** One category with its tasks. */
export type TodoCategoryWithTasks = {
  id: string;
  teamId: string;
  name: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
  tasks: TodoTaskWithAssignments[];
};

const CATEGORY_SELECT = {
  id: true,
  teamId: true,
  name: true,
  order: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TodoCategorySelect;

const TASK_WITH_ASSIGNMENTS_SELECT = {
  id: true,
  categoryId: true,
  title: true,
  description: true,
  status: true,
  order: true,
  createdAt: true,
  updatedAt: true,
  assignments: {
    select: {
      user: { select: { id: true, name: true, image: true } },
    },
    orderBy: { assignedAt: 'asc' },
  },
} satisfies Prisma.TodoTaskSelect;

type TaskWithAssignmentsRow = Prisma.TodoTaskGetPayload<{
  select: typeof TASK_WITH_ASSIGNMENTS_SELECT;
}>;

const CATEGORY_WITH_TASKS_SELECT = {
  ...CATEGORY_SELECT,
  tasks: {
    select: TASK_WITH_ASSIGNMENTS_SELECT,
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.TodoCategorySelect;

type CategoryWithTasksRow = Prisma.TodoCategoryGetPayload<{
  select: typeof CATEGORY_WITH_TASKS_SELECT;
}>;

function trimmed(value: string, message: string): string {
  const result = value.trim();
  if (result.length === 0) {
    throw new BadRequestException(message);
  }
  return result;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Injectable()
export class TodosService {
  private readonly logger = new Logger(TodosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Every category of the team with its tasks and assignments, ordered by
   * category order then task order. Only approved members of the team may read.
   */
  async listCategories(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<TodoCategoryWithTasks[]> {
    await this.requireApprovedMember(eventId, teamId, userId);

    const rows = await this.prisma.todoCategory.findMany({
      where: { teamId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      select: CATEGORY_WITH_TASKS_SELECT,
    });
    return rows.map(mapCategoryWithTasks);
  }

  /**
   * Leader-only: creates a category on the team. Category names are unique
   * within a team.
   */
  async createCategory(
    eventId: string,
    teamId: string,
    userId: string,
    input: CreateTodoCategoryDto,
  ): Promise<TodoCategoryWithTasks> {
    await this.requireOpenEvent(eventId);
    const _team = await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);

    const name = trimmed(input.name, 'Category name cannot be blank.');
    await this.assertUniqueCategoryName(teamId, name);

    const maxOrder = await this.prisma.todoCategory.findFirst({
      where: { teamId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });
    const nextOrder = (maxOrder?.order ?? 0) + 1;

    const created = await this.prisma.todoCategory.create({
      data: {
        teamId,
        name,
        order: nextOrder,
      },
      select: CATEGORY_WITH_TASKS_SELECT,
    });
    return mapCategoryWithTasks(created);
  }

  /** Leader-only: renames a category. */
  async updateCategory(
    eventId: string,
    teamId: string,
    categoryId: string,
    userId: string,
    input: UpdateTodoCategoryDto,
  ): Promise<TodoCategoryWithTasks> {
    await this.requireOpenEvent(eventId);
    const _team = await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    const _category = await this.requireCategory(teamId, categoryId);

    const data: { name?: string } = {};
    if (input.name !== undefined) {
      data.name = trimmed(input.name, 'Category name cannot be blank.');
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Provide at least one category field to update.');
    }
    if (data.name !== undefined) {
      await this.assertUniqueCategoryName(teamId, data.name, categoryId);
    }

    try {
      const updated = await this.prisma.todoCategory.update({
        where: { id: categoryId },
        data,
        select: CATEGORY_WITH_TASKS_SELECT,
      });
      return mapCategoryWithTasks(updated);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A category with that name already exists on this team.');
      }
      throw error;
    }
  }

  /** Leader-only: deletes a category and all of its tasks. */
  async deleteCategory(
    eventId: string,
    teamId: string,
    categoryId: string,
    userId: string,
  ): Promise<void> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    await this.requireCategory(teamId, categoryId);

    await this.prisma.todoCategory.delete({ where: { id: categoryId } });
  }

  /**
   * Every task of the team grouped under its category, with assignments.
   * Only approved members of the team may read.
   */
  async listTasks(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<TodoCategoryWithTasks[]> {
    await this.requireApprovedMember(eventId, teamId, userId);

    const rows = await this.prisma.todoCategory.findMany({
      where: { teamId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      select: CATEGORY_WITH_TASKS_SELECT,
    });
    return rows.map(mapCategoryWithTasks);
  }

  /**
   * Leader-only: creates a task inside a category.
   */
  async createTask(
    eventId: string,
    teamId: string,
    userId: string,
    input: CreateTodoTaskDto,
  ): Promise<TodoTaskWithAssignments> {
    await this.requireOpenEvent(eventId);
    const _team = await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    await this.requireCategory(teamId, input.categoryId);

    const title = trimmed(input.title, 'Task title cannot be blank.');
    const description =
      input.description !== undefined ? trimmed(input.description, 'Task description cannot be blank.') : null;

    const maxOrder = await this.prisma.todoTask.findFirst({
      where: { categoryId: input.categoryId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });
    const nextOrder = (maxOrder?.order ?? 0) + 1;

    const created = await this.prisma.todoTask.create({
      data: {
        categoryId: input.categoryId,
        title,
        description,
        order: nextOrder,
      },
      select: TASK_WITH_ASSIGNMENTS_SELECT,
    });
    return mapTaskWithAssignments(created);
  }

  /** Leader-only: updates a task's title, description, or status. */
  async updateTask(
    eventId: string,
    teamId: string,
    taskId: string,
    userId: string,
    input: UpdateTodoTaskDto,
  ): Promise<TodoTaskWithAssignments> {
    await this.requireOpenEvent(eventId);
    const _team = await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    await this.requireTask(taskId);

    const data: {
      title?: string;
      description?: string | null;
      status?: TodoTaskStatus;
    } = {};
    if (input.title !== undefined) {
      data.title = trimmed(input.title, 'Task title cannot be blank.');
    }
    if (input.description !== undefined) {
      data.description =
        input.description.trim().length > 0 ? input.description : null;
    }
    if (input.status !== undefined) {
      data.status = input.status;
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Provide at least one task field to update.');
    }

    const updated = await this.prisma.todoTask.update({
      where: { id: taskId },
      data,
      select: TASK_WITH_ASSIGNMENTS_SELECT,
    });
    return mapTaskWithAssignments(updated);
  }

  /** Leader-only: deletes a task and its assignments. */
  async deleteTask(
    eventId: string,
    teamId: string,
    taskId: string,
    userId: string,
  ): Promise<void> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    await this.requireTask(taskId);

    await this.prisma.todoTask.delete({ where: { id: taskId } });
  }

  /**
   * Leader-only: assigns an approved team member to a task. The pair is unique,
   * so assigning an already assigned member is a no-op that returns the
   * existing assignment.
   */
  async assignMember(
    eventId: string,
    teamId: string,
    taskId: string,
    userId: string,
    input: AssignTodoTaskDto,
  ): Promise<TodoPerson> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    await this.requireTask(taskId);

    await this.requireAssignableMember(teamId, input.userId);

    try {
      const assignment = await this.prisma.todoAssignment.create({
        data: {
          taskId,
          userId: input.userId,
          assignedById: userId,
        },
        select: {
          user: { select: { id: true, name: true, image: true } },
        },
      });
      try {
        const actor = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true },
        });
        const task = await this.prisma.todoTask.findUnique({
          where: { id: taskId },
          select: { id: true, title: true, categoryId: true },
        });
        if (actor !== null && task !== null) {
          const category = await this.prisma.todoCategory.findUnique({
            where: { id: task.categoryId },
            select: { id: true, name: true },
          });
          await this.notifications.notify([
            {
              senderId: actor.id,
              receiverId: input.userId,
              message: `${actor.name} assigned you to "${task.title}"${
                category !== null ? ` in ${category.name}` : ''
              }`,
              data: {
                kind: 'todo.assigned',
                eventId,
                teamId,
                taskId,
                categoryId: task.categoryId,
                link: `/hackathon/team?id=${encodeURIComponent(eventId)}&teamId=${encodeURIComponent(teamId)}&categoryId=${encodeURIComponent(task.categoryId)}&taskId=${encodeURIComponent(task.id)}`,
              },
            },
          ]);
        }
      } catch (error) {
        this.logger.error(
          `Could not notify user ${input.userId} of task ${taskId} assignment: ${describeError(error)}`,
        );
      }
      return mapPerson(assignment.user);
    } catch (error) {
      if (isUniqueViolation(error)) {
        // Already assigned: return the existing person row.
        const existing = await this.prisma.todoAssignment.findUnique({
          where: { taskId_userId: { taskId, userId: input.userId } },
          select: {
            user: { select: { id: true, name: true, image: true } },
          },
        });
        if (existing === null) {
          throw error;
        }
        return mapPerson(existing.user);
      }
      throw error;
    }
  }

  /** Leader-only: removes a member's assignment to a task. */
  async unassignMember(
    eventId: string,
    teamId: string,
    taskId: string,
    userId: string,
    targetUserId: string,
  ): Promise<void> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireLeader(eventId, teamId, userId);
    await this.requireTask(taskId);

    const assignment = await this.prisma.todoAssignment.findUnique({
      where: { taskId_userId: { taskId, userId: targetUserId } },
      select: { userId: true },
    });
    if (assignment === null) {
      throw new NotFoundException('That member is not assigned to this task.');
    }

    await this.prisma.todoAssignment.delete({
      where: { taskId_userId: { taskId, userId: targetUserId } },
    });
  }

  private async requireApprovedMember(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<void> {
    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { teamId: true, role: true, status: true },
    });
    if (
      membership === null ||
      membership.teamId !== teamId ||
      membership.status !== 'APPROVED'
    ) {
      throw new ForbiddenException(
        'Only approved members of this team can manage its todos.',
      );
    }
  }

  /**
   * A task can be assigned to any approved member of this team, including the
   * leader. The lookup is scoped to the team row so a stale or mismatched
   * event id on the request cannot reject a real member.
   */
  private async requireAssignableMember(
    teamId: string,
    userId: string,
  ): Promise<void> {
    const membership = await this.prisma.teamMember.findFirst({
      where: { teamId, userId, status: 'APPROVED' },
      select: { id: true },
    });
    if (membership === null) {
      throw new ForbiddenException('That user is not an approved team member.');
    }
  }

  private async requireOpenEvent(eventId: string): Promise<void> {
    const event = await this.prisma.hackathonEvent.findUnique({
      where: { id: eventId },
      select: { status: true },
    });
    if (event === null) {
      throw new NotFoundException('No event with that id.');
    }
    if (event.status !== 'PUBLISHED') {
      throw new BadRequestException(
        'Todos are only open while the event is published.',
      );
    }
  }

  private async requireTeam(
    eventId: string,
    teamId: string,
  ): Promise<{ id: string; name: string }> {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, eventId },
      select: { id: true, name: true },
    });
    if (team === null) {
      throw new NotFoundException('No team with that id on this event.');
    }
    return team;
  }

  private async requireLeader(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<void> {
    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { teamId: true, role: true, status: true },
    });
    if (
      membership === null ||
      membership.teamId !== teamId ||
      membership.role !== 'LEADER' ||
      membership.status !== 'APPROVED'
    ) {
      throw new ForbiddenException(
        'Only the team leader can manage this team\'s todos.',
      );
    }
  }

  private async requireCategory(
    teamId: string,
    categoryId: string,
  ): Promise<{ id: string; name: string }> {
    const category = await this.prisma.todoCategory.findFirst({
      where: { id: categoryId, teamId },
      select: { id: true, name: true },
    });
    if (category === null) {
      throw new NotFoundException('No category with that id on this team.');
    }
    return category;
  }

  private async requireTask(
    taskId: string,
  ): Promise<{ id: string; categoryId: string }> {
    const task = await this.prisma.todoTask.findUnique({
      where: { id: taskId },
      select: { id: true, categoryId: true },
    });
    if (task === null) {
      throw new NotFoundException('No task with that id.');
    }
    return task;
  }

  private async assertUniqueCategoryName(
    teamId: string,
    name: string,
    excludeCategoryId?: string,
  ): Promise<void> {
    const clash = await this.prisma.todoCategory.findFirst({
      where: {
        teamId,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeCategoryId === undefined
          ? {}
          : { id: { not: excludeCategoryId } }),
      },
      select: { id: true },
    });
    if (clash !== null) {
      throw new ConflictException(
        'A category with that name already exists on this team.',
      );
    }
  }
}

function mapCategoryWithTasks(row: CategoryWithTasksRow): TodoCategoryWithTasks {
  return {
    id: row.id,
    teamId: row.teamId,
    name: row.name,
    order: row.order,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tasks: row.tasks.map(mapTaskWithAssignments),
  };
}

function mapTaskWithAssignments(row: TaskWithAssignmentsRow): TodoTaskWithAssignments {
  return {
    id: row.id,
    categoryId: row.categoryId,
    title: row.title,
    description: row.description,
    status: row.status,
    order: row.order,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    assignments: row.assignments.map((a) => mapPerson(a.user)),
  };
}

function mapPerson(user: { id: string; name: string; image: string | null }): TodoPerson {
  return { id: user.id, name: user.name, image: user.image };
}
