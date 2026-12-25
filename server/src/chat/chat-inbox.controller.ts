import { Controller, Get, Param, Patch } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import type { PublicUser } from '../auth/session/public-user.js';
import { ChatService } from './chat.service.js';

/**
 * The separate chat inbox. These routes back the nav chat icon and its list;
 * they never touch the normal Notification inbox.
 */
@Controller('chat')
export class ChatInboxController {
  constructor(private readonly chat: ChatService) {}

  /** Approved team chats the caller belongs to, with their latest message. */
  @Get('channels')
  listChannels(@CurrentUser() user: PublicUser) {
    return this.chat.listChannels(user.id);
  }

  /** Unread chat-only notices (channel opened, added to an existing channel). */
  @Get('notices')
  listNotices(@CurrentUser() user: PublicUser) {
    return this.chat.listNotices(user.id);
  }

  /** Marks one chat notice read; the socket broadcasts the updated count. */
  @Patch('notices/:id/read')
  readNotice(@CurrentUser() user: PublicUser, @Param('id') id: string) {
    return this.chat.markNoticeRead(user.id, id);
  }
}
