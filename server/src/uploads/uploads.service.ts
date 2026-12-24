import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { mkdir } from 'node:fs/promises';
import {
  avatarsDirectory,
  avatarUrl,
  eventImagesDirectory,
  eventImageUrl,
} from './uploads.config.js';

/**
 * Owns the bucket's layout: the folder uploads land in and the URL an event
 * stores for one. Controllers never build a path themselves, so the static
 * handler in `main.ts` and the writer here cannot disagree.
 */
@Injectable()
export class UploadsService implements OnModuleInit {
  /** `<bucket>/event_images`, absolute. */
  get eventImagesDir(): string {
    return eventImagesDirectory();
  }

  /** `<bucket>/avatar`, absolute. */
  get avatarsDir(): string {
    return avatarsDirectory();
  }

  /** The folders ship empty in git, so make sure they exist before the first write. */
  async onModuleInit(): Promise<void> {
    await Promise.all([
      mkdir(this.eventImagesDir, { recursive: true }),
      mkdir(this.avatarsDir, { recursive: true }),
    ]);
  }

  /** The value an event stores in `imageUrls` for a file this service wrote. */
  publicUrl(filename: string): string {
    return eventImageUrl(filename);
  }

  /** The value a user stores in `image` for an avatar this service wrote. */
  avatarPublicUrl(filename: string): string {
    return avatarUrl(filename);
  }
}
