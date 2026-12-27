import { GiphyFetch } from '@giphy/js-fetch-api';
import type { GifsResult } from '@giphy/js-fetch-api';
import { makeChatGif, type ChatGif } from './chat-payload';

export type GiphyGif = GifsResult['data'][number];

export type GiphyPage = {
  gifs: GiphyGif[];
  nextOffset: number | null;
};

export const giphyKeys = {
  gifs: (query: string) => ['giphy-gifs', query] as const,
};

const PAGE_SIZE = 24;
const RATING = 'pg-13' as const;

const configuredKey: unknown = import.meta.env.VITE_GIPHY_API_KEY;
const API_KEY = typeof configuredKey === 'string' ? configuredKey.trim() : '';
let client: GiphyFetch | null = null;

function giphy(): GiphyFetch {
  if (API_KEY.length === 0) {
    throw new Error(
      'GIF search is not configured. Add VITE_GIPHY_API_KEY to client/.env and restart the dev server.',
    );
  }
  if (client === null) {
    client = new GiphyFetch(API_KEY);
  }
  return client;
}

/**
 * One page of trending GIFs, or search results when a query is present.
 * The key is read by Vite at build time from VITE_GIPHY_API_KEY.
 */
export async function fetchGiphyPage(input: {
  query: string;
  offset: number;
}): Promise<GiphyPage> {
  const query = input.query.trim();
  const options = {
    limit: PAGE_SIZE,
    offset: input.offset,
    rating: RATING,
  };
  const result =
    query.length > 0
      ? await giphy().search(query, { ...options, lang: 'en' })
      : await giphy().trending(options);
  const next = input.offset + result.data.length;
  return {
    gifs: result.data,
    nextOffset:
      result.data.length > 0 && next < result.pagination.total_count
        ? next
        : null,
  };
}

/** Small rendition for the picker grid. */
export function giphyPreviewUrl(gif: GiphyGif): string {
  return (
    gif.images.fixed_width_small?.url ??
    gif.images.fixed_width?.url ??
    gif.images.original?.url ??
    ''
  );
}

/** Pick a reasonable message-sized rendition and validate it for encryption. */
export function toChatGif(gif: GiphyGif): ChatGif | null {
  const id = String(gif.id);
  const title = gif.title.length > 0 ? gif.title : gif.alt_text ?? 'GIF';
  const candidates = [
    gif.images.downsized,
    gif.images.fixed_width,
    gif.images.original,
  ];
  for (const media of candidates) {
    if (
      media === undefined ||
      media === null ||
      typeof media.url !== 'string' ||
      media.url.length === 0
    ) {
      continue;
    }
    const normalized = makeChatGif({
      id,
      url: media.url,
      width: media.width,
      height: media.height,
      title,
    });
    if (normalized !== null) {
      return normalized;
    }
  }
  return null;
}
