'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import type { Socket } from 'socket.io-client';
import {
  RealtimeEvent,
  createSupportSocket,
  isAuthRefusal,
} from '@/lib/realtime/socket';
import { useAuthStore } from '@/store/useAuthStore';
import {
  getOlderVisitorMessages,
  getVisitorConversation,
  markVisitorConversationRead,
  mergeMessages,
  sendVisitorMessage,
  startConversation,
  type SupportMessage,
  type SupportStatus,
  type VisitorConversation,
} from '@/lib/supportApi';

/**
 * Local hint that a conversation exists (the guest cookie is httpOnly), one
 * per identity: the guest chat and each account's chat are separate.
 */
const ACTIVE_KEY = 'support-chat:active';
const hintKey = (identity: string) =>
  identity === 'guest' ? ACTIVE_KEY : `${ACTIVE_KEY}:${identity}`;
/** Token refreshes in a row before the socket gives up until reopened. */
const MAX_AUTH_RETRIES = 3;
/** Keep the socket a little after the panel is closed (quick re-open). */
const IDLE_DISCONNECT_MS = 60_000;

export type PendingMessage = {
  tempId: string;
  body: string;
  failed: boolean;
};

function readHint(identity: string) {
  try {
    return window.localStorage.getItem(hintKey(identity)) === '1';
  } catch {
    return false;
  }
}

function writeHint(identity: string, active: boolean) {
  try {
    if (active) window.localStorage.setItem(hintKey(identity), '1');
    else window.localStorage.removeItem(hintKey(identity));
  } catch {
    // storage unavailable: the chat still works, only the badge is lost
  }
}

export interface SupportChatIdentity {
  /** 'guest' or the signed-in user's id; the caller remounts on a change. */
  identity: string;
  /** False until the session is restored: no request before that. */
  enabled: boolean;
}

/**
 * Customer side of the support chat. Nothing is requested until the visitor
 * opens the chat (or has started one), and the WebSocket is open only while
 * the panel is open, plus one idle minute. Signed in, the chat is the
 * account's; signed out, it is this browser's guest chat.
 */
export function useSupportChat(
  isOpen: boolean,
  { identity, enabled }: SupportChatIdentity,
) {
  const signedIn = identity !== 'guest';
  const [conversation, setConversation] = useState<Omit<
    VisitorConversation,
    'messages' | 'hasMore'
  > | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [hinted] = useState(() => readHint(identity));
  const [state, setState] = useState<'idle' | 'ready' | 'error'>('idle');
  const [unread, setUnread] = useState(0);
  const [connection, setConnection] = useState<
    'connecting' | 'online' | 'offline'
  >('connecting');
  const socketRef = useRef<Socket | null>(null);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  const applyConversation = useCallback(
    (data: VisitorConversation | null) => {
      if (!data) {
        writeHint(identity, false);
        setConversation(null);
        setMessages([]);
        setHasMore(false);
        setUnread(0);
        return;
      }
      writeHint(identity, true);
      const { messages: page, hasMore: more, ...rest } = data;
      setConversation(rest);
      setMessages((current) => mergeMessages(current, page));
      setHasMore((current) => current || more);
      if (isOpenRef.current && data.unreadCount > 0) {
        void markVisitorConversationRead().catch(() => undefined);
      }
      setUnread(isOpenRef.current ? 0 : data.unreadCount);
    },
    [identity],
  );

  // No synchronous state change here: callers show "loading" while the
  // state is still 'idle'.
  const load = useCallback(async () => {
    try {
      applyConversation(await getVisitorConversation());
      setState('ready');
    } catch {
      setState('error');
    }
  }, [applyConversation]);

  // A returning visitor sees the unread badge without opening the chat;
  // others make no request until they open it.
  const shouldLoad = enabled && ((isOpen && state === 'idle') || hinted);
  useEffect(() => {
    if (!shouldLoad) return;
    let cancelled = false;
    getVisitorConversation().then(
      (data) => {
        if (cancelled) return;
        applyConversation(data);
        setState('ready');
      },
      () => !cancelled && setState('error'),
    );
    return () => {
      cancelled = true;
    };
  }, [shouldLoad, applyConversation]);

  /** Called when the visitor opens the panel: manager replies are read. */
  const markSeen = () => {
    if (!conversation || unread === 0) return;
    setUnread(0);
    void markVisitorConversationRead().catch(() => undefined);
  };

  // Back to 'idle': the effect above loads again while the panel is open.
  const retryLoad = () => setState('idle');

  // ---------- socket: only while the panel is open (+ idle minute) ----------

  const hasConversation = Boolean(conversation);

  useEffect(() => {
    if (!hasConversation) {
      socketRef.current?.removeAllListeners();
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    if (!isOpen) {
      const socket = socketRef.current;
      if (!socket) return;
      const timer = setTimeout(() => {
        socket.removeAllListeners();
        socket.disconnect();
        socketRef.current = null;
        setConnection('connecting');
      }, IDLE_DISCONNECT_MS);
      return () => clearTimeout(timer);
    }

    if (socketRef.current) return;
    const socket = createSupportSocket(
      signedIn ? () => useAuthStore.getState().accessToken : undefined,
    );
    socketRef.current = socket;
    let authRetries = 0;

    setConnection('connecting');
    socket.on('connect', () => {
      authRetries = 0;
      setConnection('online');
      // Catch up on replies that arrived while the socket was closed.
      void load();
    });
    socket.on('disconnect', () => setConnection('offline'));
    socket.on('connect_error', (error) => {
      setConnection('offline');
      // The conversation is gone (cookie expired or cleared).
      if (error.message === 'no_conversation') void load();
      // An expired access token: any REST call refreshes it, then retry.
      if (isAuthRefusal(error) && authRetries < MAX_AUTH_RETRIES) {
        authRetries += 1;
        void load().then(() => {
          if (socketRef.current === socket) socket.connect();
        });
      }
    });
    socket.on(
      RealtimeEvent.SupportMessage,
      ({ message }: { message: SupportMessage }) => {
        setMessages((current) => mergeMessages(current, [message]));
        if (message.sender === 'MANAGER') {
          if (isOpenRef.current && document.visibilityState === 'visible') {
            void markVisitorConversationRead().catch(() => undefined);
          } else {
            setUnread((count) => count + 1);
          }
        }
      },
    );
    socket.on(
      RealtimeEvent.SupportConversation,
      ({ status }: { status: SupportStatus }) =>
        setConversation((current) =>
          current ? { ...current, status } : current,
        ),
    );
    socket.on(
      RealtimeEvent.SupportRead,
      ({ managerLastReadAt }: { managerLastReadAt: string }) =>
        setConversation((current) =>
          current ? { ...current, managerLastReadAt } : current,
        ),
    );
    socket.connect();
  }, [isOpen, hasConversation, load, signedIn]);

  useEffect(
    () => () => {
      socketRef.current?.removeAllListeners();
      socketRef.current?.disconnect();
      socketRef.current = null;
    },
    [],
  );

  // ---------- actions ----------

  const start = async (name: string | undefined, message: string) => {
    const data = await startConversation(name, message);
    applyConversation(data);
    setState('ready');
  };

  const deliver = async (tempId: string, body: string) => {
    setPending((current) =>
      current.map((item) =>
        item.tempId === tempId ? { ...item, failed: false } : item,
      ),
    );
    try {
      const message = await sendVisitorMessage(body);
      setMessages((current) => mergeMessages(current, [message]));
      setPending((current) => current.filter((item) => item.tempId !== tempId));
      setConversation((current) =>
        current && current.status === 'CLOSED'
          ? { ...current, status: 'OPEN' }
          : current,
      );
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        void load(); // the conversation no longer exists
      }
      setPending((current) =>
        current.map((item) =>
          item.tempId === tempId ? { ...item, failed: true } : item,
        ),
      );
    }
  };

  const send = (body: string) => {
    const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setPending((current) => [...current, { tempId, body, failed: false }]);
    void deliver(tempId, body);
  };

  const retry = (tempId: string) => {
    const item = pending.find((entry) => entry.tempId === tempId);
    if (item) void deliver(tempId, item.body);
  };

  const discard = (tempId: string) =>
    setPending((current) => current.filter((item) => item.tempId !== tempId));

  const loadOlder = async () => {
    if (messages.length === 0) return;
    const page = await getOlderVisitorMessages(messages[0].id);
    setMessages((current) => mergeMessages(current, page.messages));
    setHasMore(page.hasMore);
  };

  return {
    conversation,
    messages,
    pending,
    hasMore,
    state,
    unread,
    connection,
    reload: retryLoad,
    markSeen,
    start,
    send,
    retry,
    discard,
    loadOlder,
  };
}
