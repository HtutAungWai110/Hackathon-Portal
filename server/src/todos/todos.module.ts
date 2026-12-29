import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { TodosController } from './todos.controller.js';
import { TodosService } from './todos.service.js';

@Module({
  imports: [NotificationsModule, PrismaModule],
  controllers: [TodosController],
  providers: [TodosService],
})
export class TodosModule {}
