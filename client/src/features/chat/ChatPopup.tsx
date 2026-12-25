import { useId, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ChatConversation } from './ChatConversation';
import {
  useChatWindowStore,
  type ChatWindowState,
} from './chat-window-store';
import './chat.css';

type ChatPopupProps = {
  window: ChatWindowState;
  userId: string;
};

type DragState = {
  pointerId: number;
  offsetX: number;
  offsetY: number;
};

type ResizeState = {
  pointerId: number;
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
};

/**
 * One floating chat window. The header drags it, the bottom-right corner
 * resizes it down to the size it opened at, and the conversation inside owns
 * the device key, socket, and paginated transcript.
 */
export function ChatPopup({ window, userId }: ChatPopupProps) {
  const titleId = useId();
  const dragRef = useRef<DragState | null>(null);
  const resizeRef = useRef<ResizeState | null>(null);
  const focus = useChatWindowStore((state) => state.focus);
  const close = useChatWindowStore((state) => state.close);
  const move = useChatWindowStore((state) => state.move);
  const resize = useChatWindowStore((state) => state.resize);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select')) {
      return;
    }
    if (target.closest('.chat-dialog__header') === null) {
      return;
    }
    focus(window.id);
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - window.x,
      offsetY: event.clientY - window.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    move(window.id, event.clientX - drag.offsetX, event.clientY - drag.offsetY);
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>): void {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleResizeStart(
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    focus(window.id);
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: window.width,
      startHeight: window.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleResizeMove(
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void {
    const state = resizeRef.current;
    if (state === null || state.pointerId !== event.pointerId) {
      return;
    }
    resize(
      window.id,
      state.startWidth + (event.clientX - state.startX),
      state.startHeight + (event.clientY - state.startY),
    );
  }

  function handleResizeEnd(
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void {
    if (resizeRef.current?.pointerId !== event.pointerId) {
      return;
    }
    resizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div
      className="chat-popup"
      role="dialog"
      aria-labelledby={titleId}
      style={{
        left: window.x,
        top: window.y,
        width: window.width,
        height: window.height,
        zIndex: window.z,
      }}
      onPointerDown={(event) => {
        focus(window.id);
        handlePointerDown(event);
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      <ChatConversation
        titleId={titleId}
        eventId={window.eventId}
        teamId={window.teamId}
        teamName={window.teamName}
        channelId={window.channelId}
        userId={userId}
        canWrite={window.canWrite}
        onClose={() => close(window.id)}
      />
      <button
        className="chat-popup__resize"
        type="button"
        aria-label={`Resize ${window.teamName} chat window`}
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeEnd}
        onPointerCancel={handleResizeEnd}
      />
    </div>
  );
}
