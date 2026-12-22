import { create } from 'zustand';
import {
  clearNotificationHistory,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationList,
  type StaffNotification,
} from '@/lib/notificationsApi';

export interface NotificationListState {
  items: StaffNotification[];
  nextCursor: string | null;
  isLoading: boolean;
  hasError: boolean;
  /** The first page has arrived at least once. */
  isLoaded: boolean;
}

interface NotificationsState {
  /** The "New" tab: unread notifications, newest first. */
  unread: NotificationListState;
  /** The history: read notifications, most recently read first. */
  history: NotificationListState;
  unreadCount: number;
  /**
   * (Re)loads the "New" tab and the counter: on start and after reconnect.
   * A history that was already opened is reloaded too.
   */
  load: () => Promise<void>;
  /** Loads the history the first time its tab is opened. */
  openHistory: () => Promise<void>;
  loadMore: (list: NotificationList) => Promise<void>;
  /** A pushed notification; an existing id is a refreshed one. */
  receive: (notification: StaffNotification) => void;
  /** Read in another tab or by opening the related chat: moves to history. */
  applyRead: (event: { ids?: string[]; all?: boolean }) => void;
  /** Deleted in another tab. */
  applyDeleted: (event: { ids?: string[]; read?: boolean }) => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  deleteFromHistory: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  reset: () => void;
}

const emptyList = (): NotificationListState => ({
  items: [],
  nextCursor: null,
  isLoading: false,
  hasError: false,
  isLoaded: false,
});

const initialState = () => ({
  unread: emptyList(),
  history: emptyList(),
  unreadCount: 0,
});

const byNewest = (a: StaffNotification, b: StaffNotification) =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

const listKey = (list: NotificationList) =>
  list === 'unread' ? 'unread' : 'history';

// One generation per list: a late response of an older load is ignored.
const generations = { unread: 0, history: 0 };

// Ids this tab already counted as read. The server confirms every read to
// all of the user's tabs (notification:read), this one included; without
// this set an item read here and no longer in the "New" list would be
// subtracted from the counter a second time.
let countedAsRead = new Set<string>();

export const useNotificationsStore = create<NotificationsState>((set, get) => {
  const patch = (
    list: NotificationList,
    change: Partial<NotificationListState>,
  ) =>
    set((state) => ({
      [listKey(list)]: { ...state[listKey(list)], ...change },
    }));

  const loadFirstPage = async (list: NotificationList) => {
    const key = listKey(list);
    const current = ++generations[key];
    patch(list, { isLoading: true, hasError: false });
    try {
      const page = await getNotifications(list);
      if (current !== generations[key]) return;
      // Tolerate an unexpected answer (a proxy page, an old API).
      set({
        [key]: {
          items: Array.isArray(page?.items) ? page.items : [],
          nextCursor: page?.nextCursor ?? null,
          isLoading: false,
          hasError: false,
          isLoaded: true,
        },
        unreadCount:
          typeof page?.unreadCount === 'number' ? page.unreadCount : 0,
      });
    } catch {
      if (current === generations[key]) {
        patch(list, { isLoading: false, hasError: true });
      }
    }
  };

  return {
    ...initialState(),

    load: async () => {
      await Promise.all([
        loadFirstPage('unread'),
        get().history.isLoaded ? loadFirstPage('read') : undefined,
      ]);
    },

    openHistory: async () => {
      const { history } = get();
      if (history.isLoaded || history.isLoading) return;
      await loadFirstPage('read');
    },

    loadMore: async (list) => {
      const key = listKey(list);
      const { nextCursor, isLoading } = get()[key];
      if (!nextCursor || isLoading) return;
      const current = generations[key];
      patch(list, { isLoading: true });
      try {
        const page = await getNotifications(list, nextCursor);
        if (current !== generations[key]) return;
        set((state) => {
          const known = new Set(state[key].items.map(({ id }) => id));
          return {
            [key]: {
              ...state[key],
              items: [
                ...state[key].items,
                ...page.items.filter(({ id }) => !known.has(id)),
              ],
              nextCursor: page.nextCursor,
              isLoading: false,
            },
          };
        });
      } catch {
        if (current === generations[key]) {
          patch(list, { isLoading: false, hasError: true });
        }
      }
    },

    receive: (notification) =>
      set((state) => {
        countedAsRead.delete(notification.id);
        const known = state.unread.items.some(
          ({ id }) => id === notification.id,
        );
        return {
          unread: {
            ...state.unread,
            items: [
              notification,
              ...state.unread.items.filter(({ id }) => id !== notification.id),
            ].sort(byNewest),
          },
          unreadCount: state.unreadCount + (known ? 0 : 1),
        };
      }),

    applyRead: ({ ids, all }) =>
      set((state) => {
        const readAt = new Date().toISOString();
        const targets = new Set(ids);
        const moved = state.unread.items.filter(
          ({ id }) => all || targets.has(id),
        );
        // Items outside the loaded page still lower the counter.
        const unloaded = all
          ? 0
          : [...targets].filter(
              (id) =>
                !countedAsRead.has(id) &&
                !state.unread.items.some((item) => item.id === id),
            ).length;
        for (const id of targets) countedAsRead.add(id);
        const movedIds = new Set(moved.map(({ id }) => id));
        for (const id of movedIds) countedAsRead.add(id);

        return {
          unread: {
            ...state.unread,
            items: state.unread.items.filter(({ id }) => !movedIds.has(id)),
          },
          // A loaded history shows them on top, as the server would.
          history: state.history.isLoaded
            ? {
                ...state.history,
                items: [
                  ...moved.map((item) => ({ ...item, readAt })),
                  ...state.history.items.filter(({ id }) => !movedIds.has(id)),
                ],
              }
            : state.history,
          unreadCount: all
            ? 0
            : Math.max(0, state.unreadCount - moved.length - unloaded),
        };
      }),

    applyDeleted: ({ ids, read }) =>
      set((state) => {
        if (read) {
          return {
            history: {
              ...state.history,
              items: [],
              nextCursor: null,
            },
          };
        }
        const targets = new Set(ids);
        return {
          history: {
            ...state.history,
            items: state.history.items.filter(({ id }) => !targets.has(id)),
          },
        };
      }),

    markRead: async (id) => {
      if (!get().unread.items.some((item) => item.id === id)) return;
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

    deleteFromHistory: async (id) => {
      get().applyDeleted({ ids: [id] });
      try {
        await deleteNotification(id);
      } catch {
        void loadFirstPage('read');
      }
    },

    clearHistory: async () => {
      get().applyDeleted({ read: true });
      try {
        await clearNotificationHistory();
      } catch {
        void loadFirstPage('read');
      }
    },

    reset: () => {
      generations.unread += 1;
      generations.history += 1;
      countedAsRead = new Set();
      set(initialState());
    },
  };
});
