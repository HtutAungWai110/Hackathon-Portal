import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * What an accepted participant sends to start a team. The leader is always the
 * authenticated caller, never a body field.
 */
export class CreateTeamDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  readonly name: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  readonly title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2_000)
  readonly additionalMessage: string;
}
