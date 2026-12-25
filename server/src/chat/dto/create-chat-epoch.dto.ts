import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** One wrapped group key addressed to one active device. */
export class ChatKeyEnvelopeInputDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly recipientDeviceId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  readonly iv: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1_024)
  readonly ciphertext: string;
}

export class CreateChatEpochDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly deviceId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ChatKeyEnvelopeInputDto)
  readonly envelopes: ChatKeyEnvelopeInputDto[];
}
