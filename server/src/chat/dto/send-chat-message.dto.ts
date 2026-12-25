import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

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
}
