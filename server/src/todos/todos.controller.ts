import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import type { PublicUser } from '../auth/session/public-user.js';
import {
  AssignTodoTaskDto,
} from './dto/assign-todo-task.dto.js';
import {
  CreateTodoCategoryDto,
} from './dto/create-todo-category.dto.js';
import {
  CreateTodoTaskDto,
} from './dto/create-todo-task.dto.js';
import {
  UpdateTodoCategoryDto,
} from './dto/update-todo-category.dto.js';
import {
  UpdateTodoTaskDto,
} from './dto/update-todo-task.dto.js';
import { TodosService } from './todos.service.js';

/**
 * Team todos: categories and tasks with member assignments. Reading requires
 * approved team membership; every write is leader-only. The service enforces
 * both rules.
 */
@Controller('events/:eventId/teams/:teamId/todos')
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  /** Every category of the team with its tasks and assignments. */
  @Get('categories')
  listCategories(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.todos.listCategories(eventId, teamId, user.id);
  }

  /** Leader-only: create a category on the team. */
  @Post('categories')
  createCategory(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: CreateTodoCategoryDto,
  ) {
    return this.todos.createCategory(eventId, teamId, user.id, body);
  }

  /** Leader-only: rename a category. */
  @Patch('categories/:categoryId')
  updateCategory(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('categoryId') categoryId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: UpdateTodoCategoryDto,
  ) {
    return this.todos.updateCategory(eventId, teamId, categoryId, user.id, body);
  }

  /** Leader-only: delete a category and its tasks. */
  @Delete('categories/:categoryId')
  deleteCategory(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('categoryId') categoryId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.todos.deleteCategory(eventId, teamId, categoryId, user.id);
  }

  /** Every task of the team grouped under its category, with assignments. */
  @Get()
  listTasks(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.todos.listTasks(eventId, teamId, user.id);
  }

  /** Leader-only: create a task inside a category. */
  @Post()
  createTask(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: CreateTodoTaskDto,
  ) {
    return this.todos.createTask(eventId, teamId, user.id, body);
  }

  /** Leader-only: update a task's title, description, or status. */
  @Patch(':taskId')
  updateTask(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('taskId') taskId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: UpdateTodoTaskDto,
  ) {
    return this.todos.updateTask(eventId, teamId, taskId, user.id, body);
  }

  /** Leader-only: delete a task and its assignments. */
  @Delete(':taskId')
  deleteTask(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('taskId') taskId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.todos.deleteTask(eventId, teamId, taskId, user.id);
  }

  /** Leader-only: assign an approved team member to a task. */
  @Post(':taskId/assignments')
  assignMember(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('taskId') taskId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: AssignTodoTaskDto,
  ) {
    return this.todos.assignMember(eventId, teamId, taskId, user.id, body);
  }

  /** Leader-only: remove a member's assignment to a task. */
  @Delete(':taskId/assignments/:userId')
  unassignMember(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @Param('taskId') taskId: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.todos.unassignMember(
      eventId,
      teamId,
      taskId,
      user.id,
      targetUserId,
    );
  }
}
