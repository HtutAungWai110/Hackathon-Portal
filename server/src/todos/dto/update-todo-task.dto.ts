import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { TodoTaskStatus } from '../../generated/prisma/client.js';

const TODO_TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'] as const;

export class UpdateTodoTaskDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsIn(TODO_TASK_STATUSES)
  status?: TodoTaskStatus;
}
