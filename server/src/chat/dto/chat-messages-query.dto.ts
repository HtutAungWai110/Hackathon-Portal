import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** One cursor page of ciphertext for the caller's registered chat device. */
export class ChatMessagesQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly deviceId: string;

  /** Oldest message id already held; the next page starts just before it. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly before?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  readonly limit?: number;
}
