import { useDeferredValue, useId, useState } from 'react';
import {
  EMOJI_CATEGORIES,
  type ChatEmoji,
  type EmojiCategoryId,
} from './chat-emoji';

type ChatEmojiPickerProps = {
  onPick: (emoji: string) => void;
};

type FlatEmoji = ChatEmoji & { categoryId: EmojiCategoryId };

const ALL_EMOJIS: FlatEmoji[] = EMOJI_CATEGORIES.flatMap((category) =>
  category.emojis.map((item) => ({ ...item, categoryId: category.id })),
);

function normalizeQuery(value: string): string {
  return value.trim().replace(/^:+|:+$/g, '').toLowerCase();
}

function matchesQuery(item: ChatEmoji, needle: string): boolean {
  return (
    item.shortcode.toLowerCase().includes(needle) ||
    item.name.toLowerCase().includes(needle) ||
    item.keywords.some((keyword) => keyword.toLowerCase().includes(needle))
  );
}

export function ChatEmojiPicker({ onPick }: ChatEmojiPickerProps) {
  const searchId = useId();
  const [rawQuery, setRawQuery] = useState('');
  const deferredQuery = useDeferredValue(rawQuery);
  const [categoryId, setCategoryId] =
    useState<EmojiCategoryId>('smileys');

  const needle = normalizeQuery(deferredQuery);
  const searching = needle.length > 0;
  const activeCategory =
    EMOJI_CATEGORIES.find((category) => category.id === categoryId) ??
    EMOJI_CATEGORIES[0];
  const emojis: ChatEmoji[] = searching
    ? ALL_EMOJIS.filter((item) => matchesQuery(item, needle))
    : activeCategory.emojis;
  const heading = searching ? 'Search results' : activeCategory.label;

  return (
    <div className="chat-emoji-picker">
      <label className="chat-emoji-picker__label" htmlFor={searchId}>
        Emoji
      </label>
      <input
        id={searchId}
        className="chat-emoji-picker__search"
        type="search"
        value={rawQuery}
        placeholder="Search emoji"
        autoFocus
        onChange={(event) => setRawQuery(event.target.value)}
      />

      <div
        className="chat-emoji-picker__tabs"
        aria-label="Emoji categories"
      >
        {EMOJI_CATEGORIES.map((category) => {
          const active = !searching && category.id === categoryId;
          return (
            <button
              key={category.id}
              className={
                active
                  ? 'chat-emoji-picker__tab chat-emoji-picker__tab--active'
                  : 'chat-emoji-picker__tab'
              }
              type="button"
              aria-pressed={active}
              onClick={() => {
                setRawQuery('');
                setCategoryId(category.id);
              }}
            >
              {category.label}
            </button>
          );
        })}
      </div>

      <p className="chat-emoji-picker__heading">{heading}</p>

      {emojis.length === 0 ? (
        <p className="chat-emoji-picker__empty" role="status">
          No emoji found for “{deferredQuery.trim()}”.
        </p>
      ) : (
        <ul className="chat-emoji-picker__grid" aria-label={heading}>
          {emojis.map((item) => (
            <li key={item.shortcode}>
              <button
                className="chat-emoji-picker__item"
                type="button"
                aria-label={`Insert ${item.name}`}
                title={`${item.name} :${item.shortcode}:`}
                onClick={() => onPick(item.emoji)}
              >
                {item.emoji}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="chat-emoji-picker__hint">
        Type shortcodes like <code>:smile:</code> and they decode too.
      </p>
    </div>
  );
}
