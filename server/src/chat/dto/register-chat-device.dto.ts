import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** Only the public JWK coordinates the clients need. */
export class ChatPublicKeyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  readonly kty: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  readonly crv: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  readonly x: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  readonly y: string;
}

export class RegisterChatDeviceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  readonly id: string;

  @IsObject()
  @ValidateNested()
  @Type(() => ChatPublicKeyDto)
  readonly publicKey: ChatPublicKeyDto;
}
