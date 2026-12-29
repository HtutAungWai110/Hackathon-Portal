import { IsString, MinLength } from 'class-validator';

export class AssignTodoTaskDto {
  @IsString()
  @MinLength(1)
  userId: string;
}
