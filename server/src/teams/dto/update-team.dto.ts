import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * The leader's partial edit. Omitted fields stay as they are; the service
 * trims what is sent and refuses a blank value.
 */
export class UpdateTeamDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  readonly name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  readonly title?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(2_000)
  readonly additionalMessage?: string;
}
