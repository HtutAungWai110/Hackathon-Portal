import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import type { PublicUser } from '../auth/session/public-user.js';
import { ChatService } from './chat.service.js';
import { ChatMessagesQueryDto } from './dto/chat-messages-query.dto.js';
import { ChatStateQueryDto } from './dto/chat-state-query.dto.js';
import { CreateChatEpochDto } from './dto/create-chat-epoch.dto.js';
import { SendChatMessageDto } from './dto/send-chat-message.dto.js';
import { WithArcjetRouteRateLimit } from '../arcjet-protection.guard.js';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import {
  avatarMulterOptions,
  chatAttachmentMulterOptions,
  MAX_CHAT_FILES,
  MAX_CHAT_IMAGES,
} from '../uploads/uploads.multer.js';

/**
 * One encrypted chat channel per team. Every route is signed in and the
 * service limits reads to approved members and writes to published events.
 */
@Controller('events/:eventId/teams/:teamId/chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  createChannel(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
  ) {
    return this.chat.createChannel(eventId, teamId, user.id);
  }

  @Get()
  getState(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Query() query: ChatStateQueryDto,
  ) {
    return this.chat.getState(eventId, teamId, user.id, query.deviceId);
  }

  @Get('messages')
  listMessages(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Query() query: ChatMessagesQueryDto,
  ) {
    return this.chat.listMessages(
      eventId,
      teamId,
      user.id,
      query.deviceId,
      query.before,
      query.limit,
    );
  }

  @Post('epochs')
  createEpoch(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: CreateChatEpochDto,
  ) {
    return this.chat.createEpoch(eventId, teamId, user.id, body);
  }

  @Post('messages')
  // Chat messages get their own rate limit: 5 messages per second per
  // connection, tracked separately from the general 100 requests per minute.
  @WithArcjetRouteRateLimit('1s', 5)
  createMessage(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @Body() body: SendChatMessageDto,
  ) {
    return this.chat.createMessage(eventId, teamId, user.id, body);
  }

  @Post('avatar')
  // Leader-only avatar upload for the team's chat channel.
  @UseInterceptors(FileInterceptor('image', avatarMulterOptions()))
  uploadChannelAvatar(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (file === undefined) {
      throw new BadRequestException('Attach an image.');
    }
    return this.chat.uploadChannelAvatar(
      eventId,
      teamId,
      user.id,
      file.filename,
    );
  }

  @Post('attachments')
  // Images and other files are separate multipart fields but land in one
  // bucket folder, so a message can group multiple uploads at once.
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'images', maxCount: MAX_CHAT_IMAGES },
        { name: 'files', maxCount: MAX_CHAT_FILES },
      ],
      chatAttachmentMulterOptions(),
    ),
  )
  uploadAttachments(
    @Param('eventId') eventId: string,
    @Param('teamId') teamId: string,
    @CurrentUser() user: PublicUser,
    @UploadedFiles()
    files:
      | {
          images?: Express.Multer.File[];
          files?: Express.Multer.File[];
        }
      | undefined,
  ) {
    return this.chat.uploadAttachments(eventId, teamId, user.id, {
      images: files?.images ?? [],
      files: files?.files ?? [],
    });
  }
}
