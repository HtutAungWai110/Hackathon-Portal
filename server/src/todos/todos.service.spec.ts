import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TodosService } from './todos.service.js';

type PrismaMock = {
  hackathonEvent: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  team: {
    findFirst: ReturnType<typeof vi.fn>;
  };
  teamMember: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
  };
  todoCategory: {
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  todoTask: {
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  todoAssignment: {
    findUnique: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  user: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

const TEAM_ROW = {
  id: 'team_1',
  eventId: 'event_1',
  name: 'Night Owls',
};

const CATEGORY_ROW = {
  id: 'cat_1',
  teamId: 'team_1',
  name: 'Design',
  order: 0,
  createdAt: new Date('2026-12-24T10:00:00.000Z'),
  updatedAt: new Date('2026-12-24T10:00:00.000Z'),
  tasks: [],
};

const TASK_ROW = {
  id: 'task_1',
  categoryId: 'cat_1',
  title: 'Design logo',
  description: null,
  status: 'TODO' as const,
  order: 0,
  createdAt: new Date('2026-12-24T10:00:00.000Z'),
  updatedAt: new Date('2026-12-24T10:00:00.000Z'),
  assignments: [],
};

const MEMBER_ROW = {
  teamId: 'team_1',
  role: 'LEADER' as const,
  status: 'APPROVED' as const,
};

describe('TodosService', () => {
  let service: TodosService;
  let prisma: PrismaMock;
  let notifications: NotificationsService;

  beforeEach(async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    notifications = new NotificationsService(
      { add: vi.fn().mockResolvedValue(undefined) } as never,
      { notification: { createManyAndReturn: vi.fn() } } as never,
    );
    vi.spyOn(notifications, 'notify').mockImplementation(notify);

    prisma = {
      hackathonEvent: {
        findUnique: vi.fn(),
      },
      team: {
        findFirst: vi.fn(),
      },
      teamMember: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      todoCategory: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      todoTask: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      todoAssignment: {
        findUnique: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
      },
      user: {
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        TodosService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    service = module.get(TodosService);
  });

  describe('listCategories', () => {
    it('returns categories with tasks for an approved member', async () => {
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findMany.mockResolvedValue([CATEGORY_ROW]);

      const result = await service.listCategories('event_1', 'team_1', 'user_1');

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Design');
      expect(prisma.teamMember.findUnique).toHaveBeenCalledWith({
        where: { eventId_userId: { eventId: 'event_1', userId: 'user_1' } },
        select: { teamId: true, role: true, status: true },
      });
    });

    it('throws Forbidden for a non-member', async () => {
      prisma.teamMember.findUnique.mockResolvedValue(null);

      await expect(
        service.listCategories('event_1', 'team_1', 'user_9'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('createCategory', () => {
    it('creates a category for the leader', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findFirst.mockResolvedValue(null);
      prisma.todoCategory.findFirst.mockResolvedValueOnce(null);
      prisma.todoCategory.create.mockResolvedValue({
        ...CATEGORY_ROW,
        tasks: [],
      });

      const result = await service.createCategory(
        'event_1',
        'team_1',
        'user_1',
        { name: 'Design' },
      );

      expect(result.name).toBe('Design');
      expect(prisma.todoCategory.create).toHaveBeenCalledWith({
        data: {
          teamId: 'team_1',
          name: 'Design',
          order: 1,
        },
        select: expect.any(Object),
      });
    });

    it('throws Forbidden for a non-leader', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue({
        ...MEMBER_ROW,
        role: 'MEMBER' as const,
      });

      await expect(
        service.createCategory('event_1', 'team_1', 'user_2', { name: 'Design' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws Conflict for a duplicate name', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findFirst.mockResolvedValue(CATEGORY_ROW);

      await expect(
        service.createCategory('event_1', 'team_1', 'user_1', { name: 'Design' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('updateCategory', () => {
    it('renames a category', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findFirst.mockResolvedValueOnce(CATEGORY_ROW);
      prisma.todoCategory.findFirst.mockResolvedValue(null);
      prisma.todoCategory.update.mockResolvedValue({
        ...CATEGORY_ROW,
        name: 'Redesign',
        tasks: [],
      });

      const result = await service.updateCategory(
        'event_1',
        'team_1',
        'cat_1',
        'user_1',
        { name: 'Redesign' },
      );

      expect(result.name).toBe('Redesign');
    });

    it('throws NotFound for a missing category', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findFirst.mockResolvedValue(null);

      await expect(
        service.updateCategory('event_1', 'team_1', 'cat_9', 'user_1', {
          name: 'Redesign',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('deleteCategory', () => {
    it('deletes a category', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findFirst.mockResolvedValue(CATEGORY_ROW);
      prisma.todoCategory.delete.mockResolvedValue(CATEGORY_ROW);

      await service.deleteCategory('event_1', 'team_1', 'cat_1', 'user_1');

      expect(prisma.todoCategory.delete).toHaveBeenCalledWith({
        where: { id: 'cat_1' },
      });
    });
  });

  describe('createTask', () => {
    it('creates a task for the leader', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoCategory.findFirst.mockResolvedValue(CATEGORY_ROW);
      prisma.todoTask.findFirst.mockResolvedValue(null);
      prisma.todoTask.create.mockResolvedValue(TASK_ROW);

      const result = await service.createTask(
        'event_1',
        'team_1',
        'user_1',
        { categoryId: 'cat_1', title: 'Design logo' },
      );

      expect(result.title).toBe('Design logo');
      expect(prisma.todoTask.create).toHaveBeenCalledWith({
        data: {
          categoryId: 'cat_1',
          title: 'Design logo',
          description: null,
          order: 1,
        },
        select: expect.any(Object),
      });
    });
  });

  describe('updateTask', () => {
    it('updates a task status', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.todoTask.update.mockResolvedValue({
        ...TASK_ROW,
        status: 'DONE',
      });

      const result = await service.updateTask(
        'event_1',
        'team_1',
        'task_1',
        'user_1',
        { status: 'DONE' },
      );

      expect(result.status).toBe('DONE');
    });
  });

  describe('deleteTask', () => {
    it('deletes a task', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.todoTask.delete.mockResolvedValue(TASK_ROW);

      await service.deleteTask('event_1', 'team_1', 'task_1', 'user_1');

      expect(prisma.todoTask.delete).toHaveBeenCalledWith({
        where: { id: 'task_1' },
      });
    });
  });

  describe('assignMember', () => {
    it('assigns a member to a task and notifies them', async () => {
      const actor = { id: 'user_1', name: 'Avery Jumps' };
      const assignee = { id: 'user_2', name: 'Riley Chen', image: null };

      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.teamMember.findFirst.mockResolvedValue({ id: 'member_2' });
      prisma.todoAssignment.create.mockResolvedValue({
        user: assignee,
      });
      prisma.user.findUnique.mockResolvedValue(actor);
      prisma.todoCategory.findUnique.mockResolvedValue({
        id: 'cat_1',
        name: 'Design',
      });
      prisma.todoTask.findUnique.mockResolvedValueOnce(TASK_ROW);

      const result = await service.assignMember(
        'event_1',
        'team_1',
        'task_1',
        'user_1',
        { userId: 'user_2' },
      );

      expect(result.name).toBe('Riley Chen');
      expect(prisma.todoAssignment.create).toHaveBeenCalledWith({
        data: {
          taskId: 'task_1',
          userId: 'user_2',
          assignedById: 'user_1',
        },
        select: expect.any(Object),
      });
    });

    it('throws Forbidden when the target is not an approved member of the team', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.teamMember.findFirst.mockResolvedValue(null);

      await expect(
        service.assignMember('event_1', 'team_1', 'task_1', 'user_1', {
          userId: 'user_2',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.todoAssignment.create).not.toHaveBeenCalled();
    });

    it('checks the target membership against the team row', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.teamMember.findFirst.mockResolvedValue(null);

      await expect(
        service.assignMember('event_1', 'team_1', 'task_1', 'user_1', {
          userId: 'user_2',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.teamMember.findFirst).toHaveBeenCalledWith({
        where: { teamId: 'team_1', userId: 'user_2', status: 'APPROVED' },
        select: { id: true },
      });
    });
  });

  describe('unassignMember', () => {
    it('unassigns a member from a task', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.todoAssignment.findUnique.mockResolvedValue({
        userId: 'user_2',
        taskId: 'task_1',
      });
      prisma.todoAssignment.delete.mockResolvedValue(undefined);

      await service.unassignMember(
        'event_1',
        'team_1',
        'task_1',
        'user_1',
        'user_2',
      );

      expect(prisma.todoAssignment.delete).toHaveBeenCalledWith({
        where: { taskId_userId: { taskId: 'task_1', userId: 'user_2' } },
      });
    });

    it('throws NotFound when the member is not assigned', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({
        id: 'event_1',
        status: 'PUBLISHED',
      });
      prisma.team.findFirst.mockResolvedValue(TEAM_ROW);
      prisma.teamMember.findUnique.mockResolvedValue(MEMBER_ROW);
      prisma.todoTask.findUnique.mockResolvedValue(TASK_ROW);
      prisma.todoAssignment.findUnique.mockResolvedValue(null);

      await expect(
        service.unassignMember('event_1', 'team_1', 'task_1', 'user_1', 'user_2'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
