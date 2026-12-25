import { Body, Controller, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import type { PublicUser } from '../auth/session/public-user.js';
import { ChatService } from './chat.service.js';
import { RegisterChatDeviceDto } from './dto/register-chat-device.dto.js';

/** Public device keys used to wrap team chat group keys per browser. */
@Controller('chat/devices')
export class ChatDevicesController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  register(
    @CurrentUser() user: PublicUser,
    @Body() body: RegisterChatDeviceDto,
  ) {
    return this.chat.registerDevice(user.id, body);
  }
}
