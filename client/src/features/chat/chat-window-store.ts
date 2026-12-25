import { create } from 'zustand';

export const CHAT_WINDOW_DEFAULT_WIDTH = 420;
export const CHAT_WINDOW_DEFAULT_HEIGHT = 560;
const VIEWPORT_MARGIN = 8;
const CASCADE_STEP = 26;

export type ChatWindowInput = {
  ownerId: string;
  eventId: string;
  teamId: string;
  teamName: string;
  channelId: string;
  canWrite: boolean;
};

export type ChatWindowState = ChatWindowInput & {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  z: number;
};

type ChatWindowStore = {
  windows: ChatWindowState[];
  open: (input: ChatWindowInput) => void;
  close: (id: string) => void;
  focus: (id: string) => void;
  move: (id: string, x: number, y: number) => void;
  resize: (id: string, width: number, height: number) => void;
  clearOwner: (ownerId: string) => void;
};

let zCounter = 20;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}

function viewport(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800 };
  }
  return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * Open popup chat windows. A notice click opens at the default size, which is
 * also the stored minimum, so a window can grow or move but never be shrunk
 * below how it first appeared.
 */
export const useChatWindowStore = create<ChatWindowStore>((set, get) => ({
  windows: [],
  open: (input) => {
    const existing = get().windows.find(
      (item) => item.id === input.channelId && item.ownerId === input.ownerId,
    );
    if (existing !== undefined) {
      zCounter += 1;
      set((state) => ({
        windows: state.windows.map((item) =>
          item.id === existing.id
            ? { ...item, ...input, z: zCounter }
            : item,
        ),
      }));
      return;
    }
    const screen = viewport();
    const width = Math.min(
      CHAT_WINDOW_DEFAULT_WIDTH,
      Math.max(280, screen.width - VIEWPORT_MARGIN * 2),
    );
    const height = Math.min(
      CHAT_WINDOW_DEFAULT_HEIGHT,
      Math.max(320, screen.height - VIEWPORT_MARGIN * 2),
    );
    const cascadeIndex = get().windows.filter(
      (item) => item.ownerId === input.ownerId,
    ).length;
    const offset = cascadeIndex * CASCADE_STEP;
    const x = clamp(
      screen.width - width - 24 - offset,
      VIEWPORT_MARGIN,
      screen.width - width - VIEWPORT_MARGIN,
    );
    const y = clamp(
      screen.height - height - 24 - offset,
      VIEWPORT_MARGIN,
      screen.height - height - VIEWPORT_MARGIN,
    );
    zCounter += 1;
    set((state) => ({
      windows: [
        ...state.windows,
        {
          ...input,
          id: input.channelId,
          x,
          y,
          width,
          height,
          minWidth: width,
          minHeight: height,
          z: zCounter,
        },
      ],
    }));
  },
  close: (id) => {
    set((state) => ({
      windows: state.windows.filter((item) => item.id !== id),
    }));
  },
  focus: (id) => {
    const target = get().windows.find((item) => item.id === id);
    if (target === undefined) {
      return;
    }
    zCounter += 1;
    const z = zCounter;
    set((state) => ({
      windows: state.windows.map((item) =>
        item.id === id ? { ...item, z } : item,
      ),
    }));
  },
  move: (id, x, y) => {
    const screen = viewport();
    set((state) => ({
      windows: state.windows.map((item) => {
        if (item.id !== id) {
          return item;
        }
        const minimumVisible = 72;
        return {
          ...item,
          x: clamp(
            x,
            minimumVisible - item.width,
            screen.width - minimumVisible,
          ),
          y: clamp(y, 0, screen.height - minimumVisible),
        };
      }),
    }));
  },
  resize: (id, width, height) => {
    set((state) => ({
      windows: state.windows.map((item) =>
        item.id === id
          ? {
              ...item,
              width: Math.max(item.minWidth, width),
              height: Math.max(item.minHeight, height),
            }
          : item,
      ),
    }));
  },
  clearOwner: (ownerId) => {
    set((state) => ({
      windows: state.windows.filter((item) => item.ownerId !== ownerId),
    }));
  },
}));
