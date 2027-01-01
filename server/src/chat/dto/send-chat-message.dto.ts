import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SendChatMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly deviceId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly epochId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  readonly iv: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(16_000)
  readonly ciphertext: string;

  /** Uploaded attachment paths; multiple images are grouped in one array. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  readonly filePath?: string[];
}
