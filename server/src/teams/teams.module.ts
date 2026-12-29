import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MyTeamsController } from './my-teams.controller.js';
import { TeamsController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';

@Module({
  imports: [NotificationsModule, ChatModule],
  controllers: [TeamsController, MyTeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
