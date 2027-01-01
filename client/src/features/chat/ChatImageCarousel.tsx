import { useEffect, useRef } from 'react';
import type { TouchEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from 'lucide-react';
import { apiAssetUrl } from '../../lib/api-config';
import type { ChatAttachment } from './chat-payload';

type ChatImageCarouselProps = {
  images: ChatAttachment[];
  /** The image being shown. Always a valid index. */
  index: number;
  /** Used in the accessible name, such as the sender's name. */
  title: string;
  onClose: () => void;
  onNavigate: (index: number) => void;
};

const SWIPE_THRESHOLD = 40;

/**
 * Full-size viewer for a message's image group. It is a modal dialog so focus
 * moves in, Escape closes, Tab stays inside, and closing returns focus to the
 * thumbnail that opened it. Arrow keys and horizontal swipes move between the
 * images in the same message.
 */
export function ChatImageCarousel({
  images,
  index,
  title,
  onClose,
  onNavigate,
}: ChatImageCarouselProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);
  const count = images.length;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    closeRef.current?.focus();
    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'ArrowRight' && index < count - 1) {
        event.preventDefault();
        onNavigate(index + 1);
      } else if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault();
        onNavigate(index - 1);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [count, index, onNavigate]);

  function handleTouchStart(event: TouchEvent<HTMLDivElement>): void {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>): void {
    const start = touchStartX.current;
    touchStartX.current = null;
    if (start === null || count < 2) {
      return;
    }
    const end = event.changedTouches[0]?.clientX;
    if (end === undefined) {
      return;
    }
    const delta = end - start;
    if (delta <= -SWIPE_THRESHOLD && index < count - 1) {
      onNavigate(index + 1);
    } else if (delta >= SWIPE_THRESHOLD && index > 0) {
      onNavigate(index - 1);
    }
  }

  const current = images[index];

  return (
    <dialog
      className="chat-carousel"
      ref={dialogRef}
      aria-label={`Images from ${title}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // Only the backdrop closes it; clicks on the image or controls stay.
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="chat-carousel__bar">
        <p className="chat-carousel__count" aria-live="polite">
          {index + 1} / {count}
        </p>
        {current !== undefined ? (
          <p className="chat-carousel__name" title={current.name}>
            {current.name}
          </p>
        ) : null}
        <button
          className="chat-carousel__control"
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
        >
          <XIcon aria-hidden="true" size={20} />
        </button>
      </div>

      <figure
        className="chat-carousel__stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="chat-carousel__track"
          style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
        >
          {images.map((image, imageIndex) => (
            <div
              className="chat-carousel__slide"
              key={image.path}
              aria-hidden={imageIndex !== index}
            >
              <img
                src={apiAssetUrl(image.path)}
                alt={`${image.name}, image ${imageIndex + 1} of ${count}`}
                decoding="async"
              />
            </div>
          ))}
        </div>
      </figure>

      {count > 1 ? (
        <>
          <button
            className="chat-carousel__control chat-carousel__control--prev"
            type="button"
            disabled={index === 0}
            onClick={() => onNavigate(index - 1)}
            aria-label="Previous image"
          >
            <ChevronLeftIcon aria-hidden="true" size={24} />
          </button>
          <button
            className="chat-carousel__control chat-carousel__control--next"
            type="button"
            disabled={index === count - 1}
            onClick={() => onNavigate(index + 1)}
            aria-label="Next image"
          >
            <ChevronRightIcon aria-hidden="true" size={24} />
          </button>
        </>
      ) : null}
    </dialog>
  );
}
