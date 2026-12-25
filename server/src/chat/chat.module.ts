import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ChatController } from './chat.controller.js';
import { ChatDevicesController } from './chat-devices.controller.js';
import { ChatInboxController } from './chat-inbox.controller.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [ChatController, ChatDevicesController, ChatInboxController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
