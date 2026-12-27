import { useEffect, useId, useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { RotateCwIcon } from 'lucide-react';
import {
  fetchGiphyPage,
  giphyKeys,
  giphyPreviewUrl,
  toChatGif,
  type GiphyGif,
} from './giphy-api';
import type { ChatGif } from './chat-payload';

type ChatGifPickerProps = {
  onSelect: (gif: ChatGif) => void;
};

const SEARCH_DEBOUNCE_MS = 300;

export function ChatGifPicker({ onSelect }: ChatGifPickerProps) {
  const searchId = useId();
  const [rawQuery, setRawQuery] = useState('');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const sentinelRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(rawQuery.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [rawQuery]);

  const gifsQuery = useInfiniteQuery({
    queryKey: giphyKeys.gifs(query),
    queryFn: ({ pageParam }) => fetchGiphyPage({ query, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextOffset,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const seen = new Set<string>();
  const gifs: GiphyGif[] = [];
  for (const page of gifsQuery.data?.pages ?? []) {
    for (const gif of page.gifs) {
      const id = String(gif.id);
      if (!seen.has(id)) {
        seen.add(id);
        gifs.push(gif);
      }
    }
  }

  const { fetchNextPage, hasNextPage, isFetchNextPageError, isFetchingNextPage } =
    gifsQuery;

  useEffect(() => {
    const list = listRef.current;
    const sentinel = sentinelRef.current;
    if (
      list === null ||
      sentinel === null ||
      !hasNextPage ||
      isFetchingNextPage ||
      isFetchNextPageError
    ) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void fetchNextPage();
        }
      },
      { root: list },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [
    fetchNextPage,
    hasNextPage,
    isFetchNextPageError,
    isFetchingNextPage,
    gifs.length,
  ]);

  function choose(gif: GiphyGif): void {
    const normalized = toChatGif(gif);
    if (normalized === null) {
      setNotice('That GIF could not be sent. Pick another one.');
      return;
    }
    setNotice(null);
    onSelect(normalized);
  }

  return (
    <div className="chat-gif-picker">
      <label className="chat-gif-picker__label" htmlFor={searchId}>
        Find a GIF
      </label>
      <input
        id={searchId}
        className="chat-gif-picker__search"
        type="search"
        value={rawQuery}
        placeholder="Search GIPHY"
        autoFocus
        onChange={(event) => setRawQuery(event.target.value)}
      />

      {notice !== null ? (
        <p className="chat-gif-picker__error" role="alert">
          {notice}
        </p>
      ) : null}

      {gifsQuery.isPending ? (
        <p className="chat-gif-picker__status" role="status">
          Loading GIFs…
        </p>
      ) : gifsQuery.isError && gifs.length === 0 ? (
        <div className="chat-gif-picker__error" role="alert">
          <p>
            {gifsQuery.error instanceof Error
              ? gifsQuery.error.message
              : 'Could not load GIFs. Try again.'}
          </p>
          <button
            className="chat-gif-picker__retry"
            type="button"
            onClick={() => {
              void gifsQuery.refetch();
            }}
          >
            <RotateCwIcon aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : gifs.length === 0 ? (
        <p className="chat-gif-picker__status">
          {query.length > 0
            ? `No GIFs found for “${query}”.`
            : 'No trending GIFs right now.'}
        </p>
      ) : (
        <ul
          ref={listRef}
          className="chat-gif-picker__grid"
          aria-label="GIF results"
        >
          {gifs.map((gif) => {
            const title = gif.title.trim();
            return (
              <li key={String(gif.id)}>
                <button
                  className="chat-gif-picker__item"
                  type="button"
                  aria-label={title.length > 0 ? `Send GIF: ${title}` : 'Send GIF'}
                  title={title.length > 0 ? title : 'Send GIF'}
                  onClick={() => choose(gif)}
                >
                  <img
                    src={giphyPreviewUrl(gif)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                </button>
              </li>
            );
          })}
          {hasNextPage || isFetchNextPageError ? (
            <li ref={sentinelRef} className="chat-gif-picker__sentinel">
              {isFetchNextPageError ? (
                <button
                  className="chat-gif-picker__more"
                  type="button"
                  onClick={() => {
                    void fetchNextPage();
                  }}
                >
                  <RotateCwIcon aria-hidden="true" />
                  Couldn&apos;t load more. Try again
                </button>
              ) : isFetchingNextPage ? (
                <span role="status">Loading more GIFs…</span>
              ) : null}
            </li>
          ) : null}
        </ul>
      )}

      <p className="chat-gif-picker__attribution">
        <a href="https://giphy.com" target="_blank" rel="noreferrer">
          Powered by GIPHY
        </a>
      </p>
    </div>
  );
}
