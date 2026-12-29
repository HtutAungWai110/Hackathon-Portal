import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateTodoTaskDto {
  @IsString()
  @MinLength(1)
  categoryId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
