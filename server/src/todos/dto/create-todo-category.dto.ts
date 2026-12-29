import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateTodoCategoryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;
}
