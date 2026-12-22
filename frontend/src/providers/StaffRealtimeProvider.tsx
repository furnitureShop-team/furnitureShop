'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Socket } from 'socket.io-client';
import axiosApi from '@/axios';
import { useAuthStore } from '@/store/useAuthStore';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import {
  RealtimeEvent,
  createStaffSocket,
  isAuthRefusal,
} from '@/lib/realtime/socket';
import type { StaffNotification } from '@/lib/notificationsApi';

interface StaffRealtime {
  socket: Socket | null;
  /** Increases on every (re)connect: pages reload their data over REST. */
  connectionId: number;
}

const StaffRealtimeContext = createContext<StaffRealtime>({
  socket: null,
  connectionId: 0,
});

export const useStaffRealtime = () => useContext(StaffRealtimeContext);

const MAX_AUTH_RETRIES = 3;

/**
 * One staff WebSocket per admin tab while a staff user is signed in. It is
 * closed on logout or session expiry, and reconnected with a refreshed
 * access token when the server closes it (token expiry).
 */
export function StaffRealtimeProvider({ children }: { children: ReactNode }) {
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const [value, setValue] = useState<StaffRealtime>({
    socket: null,
    connectionId: 0,
  });

  useEffect(() => {
    if (!userId) return;

    const notifications = useNotificationsStore.getState();
    const socket = createStaffSocket(() => useAuthStore.getState().accessToken);
    let authRetries = 0;
    let stopped = false;
    let loaded = false;
    // Loading after the socket is connected leaves no gap in which a pushed
    // notification could be missed; reconnects reload what was missed.
    const loadOnce = () => {
      loaded = true;
      void notifications.load();
    };

    // Any authenticated REST call refreshes an expired access token (axios
    // interceptor); then the socket can reconnect with the new one.
    const reconnectWithFreshToken = async () => {
      if (stopped || authRetries >= MAX_AUTH_RETRIES) return;
      authRetries += 1;
      try {
        await axiosApi.get('/notifications/unread-count');
      } catch {
        return; // signed out: the effect cleanup closes the socket
      }
      if (!stopped) {
        setTimeout(() => !stopped && socket.connect(), 1_000 * authRetries);
      }
    };

    socket.on('connect', () => {
      authRetries = 0;
      setValue((current) => ({
        socket,
        connectionId: current.connectionId + 1,
      }));
      loadOnce();
    });
    socket.on('connect_error', (error) => {
      if (isAuthRefusal(error)) void reconnectWithFreshToken();
      // Without live updates the list still works over REST.
      else if (!loaded) loadOnce();
    });
    socket.on('disconnect', (reason) => {
      // The server closes the socket when the access token expires.
      if (reason === 'io server disconnect') void reconnectWithFreshToken();
    });
    socket.on(RealtimeEvent.NotificationNew, (item: StaffNotification) =>
      useNotificationsStore.getState().receive(item),
    );
    socket.on(
      RealtimeEvent.NotificationRead,
      (event: { ids?: string[]; all?: boolean }) =>
        useNotificationsStore.getState().applyRead(event),
    );
    socket.on(
      RealtimeEvent.NotificationDeleted,
      (event: { ids?: string[]; read?: boolean }) =>
        useNotificationsStore.getState().applyDeleted(event),
    );

    // The socket is published on "connect": nothing can arrive before that.
    socket.connect();

    return () => {
      stopped = true;
      socket.removeAllListeners();
      socket.disconnect();
      useNotificationsStore.getState().reset();
      setValue({ socket: null, connectionId: 0 });
    };
  }, [userId]);

  return (
    <StaffRealtimeContext.Provider value={value}>
      {children}
    </StaffRealtimeContext.Provider>
  );
}
