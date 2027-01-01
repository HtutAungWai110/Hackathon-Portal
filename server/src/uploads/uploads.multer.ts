import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs';
import { diskStorage } from 'multer';
import {
  avatarsDirectory,
  chatAttachmentsDirectory,
  eventImagesDirectory,
} from './uploads.config.js';

/** One event cannot carry more than this many images. */
export const MAX_EVENT_IMAGES = 8;

/** 5 MB per image: enough for a photograph, not for a disc image. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Chat upload limits: up to eight images plus eight other files per message. */
export const MAX_CHAT_IMAGES = 8;
export const MAX_CHAT_FILES = 8;
export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Accepted types, and the extension each one is written with. The extension
 * comes from the declared MIME type rather than the uploaded filename, so a
 * request cannot choose what lands on disk. SVG is deliberately absent: it is
 * a script container, and these files are served from the API's own origin.
 */
const IMAGE_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
  ['image/gif', '.gif'],
]);

/**
 * Non-image chat attachments. HTML, SVG, XML, and scripts are deliberately
 * absent: uploaded files are served from the API's own origin and must never
 * be rendered as active content.
 */
const FILE_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ['application/pdf', '.pdf'],
  ['text/plain', '.txt'],
  ['text/csv', '.csv'],
  ['application/json', '.json'],
  ['application/zip', '.zip'],
  ['application/x-zip-compressed', '.zip'],
  ['application/msword', '.doc'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.docx',
  ],
  ['application/vnd.ms-excel', '.xls'],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xlsx',
  ],
  ['application/vnd.ms-powerpoint', '.ppt'],
  [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.pptx',
  ],
  ['audio/mpeg', '.mp3'],
  ['audio/wav', '.wav'],
  ['audio/x-wav', '.wav'],
  ['audio/ogg', '.ogg'],
  ['video/mp4', '.mp4'],
  ['video/webm', '.webm'],
  ['application/octet-stream', '.bin'],
]);

const UNSUPPORTED_TYPE =
  'Unsupported image type. Use JPEG, PNG, WebP, AVIF, or GIF.';
const UNSUPPORTED_FILE_TYPE =
  'Unsupported file type. Attach images with the image picker and documents, archives, audio, or video as files.';

function extensionFor(fieldname: string, mimetype: string): string | undefined {
  if (fieldname === 'images') {
    return IMAGE_EXTENSIONS.get(mimetype);
  }
  if (fieldname === 'files') {
    return FILE_EXTENSIONS.get(mimetype);
  }
  return undefined;
}

/**
 * Disk storage inside one bucket folder, with an extension taken from the
 * declared MIME type rather than the uploaded filename. The folder is resolved
 * at upload time so it always matches the bucket the static handler serves.
 */
function imageStorage(directory: () => string) {
  return diskStorage({
    destination: (_request, _file, callback) => {
      const target = directory();
      mkdir(target, { recursive: true }, (error) => {
        callback(error, target);
      });
    },
    filename: (_request, file, callback) => {
      const extension = IMAGE_EXTENSIONS.get(file.mimetype);
      if (extension === undefined) {
        callback(new BadRequestException(UNSUPPORTED_TYPE), '');
        return;
      }
      // A collision is not possible in practice, but a unique name also
      // means two uploads of the same photo never overwrite each other.
      callback(null, `${Date.now()}-${randomUUID()}${extension}`);
    },
  });
}

/**
 * Chat attachment storage: images and other files share one folder, and each
 * field has its own accepted MIME types and extension map.
 */
function chatAttachmentStorage() {
  return diskStorage({
    destination: (_request, _file, callback) => {
      const target = chatAttachmentsDirectory();
      mkdir(target, { recursive: true }, (error) => {
        callback(error, target);
      });
    },
    filename: (_request, file, callback) => {
      const extension = extensionFor(file.fieldname, file.mimetype);
      if (extension === undefined) {
        callback(
          new BadRequestException(
            file.fieldname === 'images' ? UNSUPPORTED_TYPE : UNSUPPORTED_FILE_TYPE,
          ),
          '',
        );
        return;
      }
      callback(null, `${Date.now()}-${randomUUID()}${extension}`);
    },
  });
}

function imageFileFilter(
  _request: unknown,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
) {
  if (!IMAGE_EXTENSIONS.has(file.mimetype)) {
    callback(new BadRequestException(UNSUPPORTED_TYPE), false);
    return;
  }
  callback(null, true);
}

function chatAttachmentFileFilter(
  _request: unknown,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
) {
  if (extensionFor(file.fieldname, file.mimetype) === undefined) {
    callback(
      new BadRequestException(
        file.fieldname === 'images' ? UNSUPPORTED_TYPE : UNSUPPORTED_FILE_TYPE,
      ),
      false,
    );
    return;
  }
  callback(null, true);
}

function imageMulterOptions(directory: () => string, maxFiles: number) {
  return {
    storage: imageStorage(directory),
    limits: { fileSize: MAX_IMAGE_BYTES, files: maxFiles },
    fileFilter: imageFileFilter,
  };
}

/**
 * The multer configuration for event images: disk storage inside the bucket,
 * images only, and a hard size and count limit.
 *
 * It is a plain function, not a provider method, because decorators are
 * evaluated before the container exists. Nothing here reads configuration:
 * the bucket location is derived from the working directory by
 * `eventImagesDirectory`, which is the same function the static handler uses.
 */
export function eventImageMulterOptions() {
  return imageMulterOptions(eventImagesDirectory, MAX_EVENT_IMAGES);
}

/**
 * One avatar per upload, stored under `<bucket>/avatar` with the same type
 * and size rules as event images. A profile avatar is replaced rather than
 * accumulated, so each request carries exactly one file.
 */
export function avatarMulterOptions() {
  return imageMulterOptions(avatarsDirectory, 1);
}

/**
 * Chat attachments: two fields, `images` and `files`, stored together under
 * `<bucket>/chat_attachments`. Field-level counts are capped by the
 * `FileFieldsInterceptor` call; the shared size cap and total count live here.
 */
export function chatAttachmentMulterOptions() {
  return {
    storage: chatAttachmentStorage(),
    limits: {
      fileSize: MAX_CHAT_FILE_BYTES,
      files: MAX_CHAT_IMAGES + MAX_CHAT_FILES,
    },
    fileFilter: chatAttachmentFileFilter,
  };
}
