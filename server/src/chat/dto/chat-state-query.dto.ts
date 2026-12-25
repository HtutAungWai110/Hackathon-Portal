import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Selects which of the caller's registered devices is reading the chat. */
export class ChatStateQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly deviceId: string;
}
