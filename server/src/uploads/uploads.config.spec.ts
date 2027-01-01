import { join } from 'node:path';
import {
  avatarUrl,
  avatarsDirectory,
  chatAttachmentsDirectory,
  chatAttachmentUrl,
  eventImagesDirectory,
  eventImageUrl,
  resolveBucketRoot,
} from './uploads.config.js';

describe('bucket paths', () => {
  it('sits in the package the API runs from', () => {
    expect(resolveBucketRoot()).toBe(join(process.cwd(), 'bucket'));
  });

  it('keeps event images in their own folder', () => {
    expect(eventImagesDirectory()).toBe(
      join(process.cwd(), 'bucket', 'event_images'),
    );
  });

  it('builds the URL the static handler serves', () => {
    expect(eventImageUrl('one.png')).toBe('/bucket/event_images/one.png');
  });

  it('keeps avatars in their own folder under /bucket/avatar', () => {
    expect(avatarsDirectory()).toBe(join(process.cwd(), 'bucket', 'avatar'));
    expect(avatarUrl('me.png')).toBe('/bucket/avatar/me.png');
  });

  it('keeps chat attachments in their own folder under /bucket/chat_attachments', () => {
    expect(chatAttachmentsDirectory()).toBe(
      join(process.cwd(), 'bucket', 'chat_attachments'),
    );
    expect(chatAttachmentUrl('doc.pdf')).toBe(
      '/bucket/chat_attachments/doc.pdf',
    );
  });
});
