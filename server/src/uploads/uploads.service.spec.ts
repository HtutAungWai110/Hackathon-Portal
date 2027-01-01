import { Test } from '@nestjs/testing';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { UploadsService } from './uploads.service.js';

describe('UploadsService', () => {
  let service: UploadsService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [UploadsService],
    }).compile();

    service = module.get<UploadsService>(UploadsService);
  });

  it('creates the upload folders before the first upload needs them', async () => {
    await service.onModuleInit();

    const images = await stat(service.eventImagesDir);
    const avatars = await stat(service.avatarsDir);
    const attachments = await stat(service.chatAttachmentsDir);
    expect(images.isDirectory()).toBe(true);
    expect(avatars.isDirectory()).toBe(true);
    expect(attachments.isDirectory()).toBe(true);
  });

  it('points at the folders the static handler serves under /bucket', () => {
    expect(service.eventImagesDir).toBe(
      join(process.cwd(), 'bucket', 'event_images'),
    );
    expect(service.publicUrl('123-photo.png')).toBe(
      '/bucket/event_images/123-photo.png',
    );
    expect(service.avatarsDir).toBe(join(process.cwd(), 'bucket', 'avatar'));
    expect(service.avatarPublicUrl('me.png')).toBe('/bucket/avatar/me.png');
    expect(service.chatAttachmentsDir).toBe(
      join(process.cwd(), 'bucket', 'chat_attachments'),
    );
    expect(service.chatAttachmentPublicUrl('doc.pdf')).toBe(
      '/bucket/chat_attachments/doc.pdf',
    );
  });
});
