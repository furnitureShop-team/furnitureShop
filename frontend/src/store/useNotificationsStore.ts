import { create } from 'zustand';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type StaffNotification,
} from '@/lib/notificationsApi';

interface NotificationsState {
  items: StaffNotification[];
  unreadCount: number;
  nextCursor: string | null;
  isLoading: boolean;
  hasError: boolean;
  /** (Re)loads the first page and the counter: on start and after reconnect. */
  load: () => Promise<void>;
  loadMore: () => Promise<void>;
  /** A pushed notification; an existing id is a refreshed one. */
  receive: (notification: StaffNotification) => void;
  /** Read in another tab or by opening the related chat. */
  applyRead: (event: { ids?: string[]; all?: boolean }) => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  reset: () => void;
}

const initialState = {
  items: [] as StaffNotification[],
  unreadCount: 0,
  nextCursor: null as string | null,
  isLoading: false,
  hasError: false,
};

const byNewest = (a: StaffNotification, b: StaffNotification) =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

// One generation per load: a late response of an old load is ignored.
let generation = 0;

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  ...initialState,

  load: async () => {
    const current = ++generation;
    set({ isLoading: true, hasError: false });
    try {
      const page = await getNotifications();
      if (current !== generation) return;
      set({
        items: page.items,
        unreadCount: page.unreadCount,
        nextCursor: page.nextCursor,
        isLoading: false,
      });
    } catch {
      if (current === generation) set({ isLoading: false, hasError: true });
    }
  },

  loadMore: async () => {
    const { nextCursor, isLoading } = get();
    if (!nextCursor || isLoading) return;
    const current = generation;
    set({ isLoading: true });
    try {
      const page = await getNotifications(nextCursor);
      if (current !== generation) return;
      set((state) => {
        const known = new Set(state.items.map(({ id }) => id));
        return {
          items: [
            ...state.items,
            ...page.items.filter(({ id }) => !known.has(id)),
          ],
          nextCursor: page.nextCursor,
          isLoading: false,
        };
      });
    } catch {
      if (current === generation) set({ isLoading: false, hasError: true });
    }
  },

  receive: (notification) =>
    set((state) => {
      const previous = state.items.find(({ id }) => id === notification.id);
      const wasUnread = previous ? !previous.readAt : false;
      const isUnread = !notification.readAt;
      return {
        items: [
          notification,
          ...state.items.filter(({ id }) => id !== notification.id),
        ].sort(byNewest),
        unreadCount: Math.max(
          0,
          state.unreadCount + Number(isUnread) - Number(wasUnread),
        ),
      };
    }),

  applyRead: ({ ids, all }) =>
    set((state) => {
      const readAt = new Date().toISOString();
      if (all) {
        return {
          items: state.items.map((item) =>
            item.readAt ? item : { ...item, readAt },
          ),
          unreadCount: 0,
        };
      }
      const targets = new Set(ids);
      let changed = 0;
      const items = state.items.map((item) => {
        if (item.readAt || !targets.has(item.id)) return item;
        changed += 1;
        return { ...item, readAt };
      });
      // Items outside the loaded page still lower the counter.
      const unloaded = [...targets].filter(
        (id) => !state.items.some((item) => item.id === id),
      ).length;
      return {
        items,
        unreadCount: Math.max(0, state.unreadCount - changed - unloaded),
      };
    }),

  markRead: async (id) => {
    const item = get().items.find((notification) => notification.id === id);
    if (!item || item.readAt) return;
    get().applyRead({ ids: [id] });
    try {
      await markNotificationRead(id);
    } catch {
      void get().load(); // put the true state back
    }
  },

  markAllRead: async () => {
    if (get().unreadCount === 0) return;
    get().applyRead({ all: true });
    try {
      await markAllNotificationsRead();
    } catch {
      void get().load();
    }
  },

  reset: () => {
    generation += 1;
    set(initialState);
  },
}));
