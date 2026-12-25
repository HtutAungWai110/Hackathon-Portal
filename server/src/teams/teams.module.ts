import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TeamsController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';

@Module({
  imports: [NotificationsModule, ChatModule],
  controllers: [TeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
