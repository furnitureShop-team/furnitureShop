import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import SupportChat from '@/widgets/SupportChat/SupportChat';
import { useAuthStore } from '@/store/useAuthStore';
import type { AuthUser } from '@/types/auth';
import enMessages from '../src/messages/en.json';

vi.mock('@/axios', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

type Handler = (...args: unknown[]) => void;
const sockets: {
  handlers: Map<string, Handler>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}[] = [];
const socketTokens: (string | null)[] = [];

vi.mock('@/lib/realtime/socket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/realtime/socket')>()),
  createSupportSocket: (getToken?: () => string | null) => {
    socketTokens.push(getToken?.() ?? null);
    const handlers = new Map<string, Handler>();
    const socket = {
      handlers,
      on: (event: string, handler: Handler) => handlers.set(event, handler),
      removeAllListeners: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    sockets.push(socket);
    return socket;
  },
}));

const conversation = {
  id: 'conv-1',
  visitorName: 'Aidar',
  status: 'OPEN',
  managerLastReadAt: null,
  unreadCount: 0,
  hasMore: false,
  messages: [
    {
      id: 'm1',
      conversationId: 'conv-1',
      sender: 'CUSTOMER',
      authorName: null,
      body: 'Do you deliver?',
      createdAt: '2026-12-22T10:00:00.000Z',
    },
  ],
};

function renderChat() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <SupportChat />
    </NextIntlClientProvider>,
  );
}

const customer = {
  id: 'user-1',
  username: 'ruslan',
  displayName: 'Ruslan',
  role: 'USER',
} as unknown as AuthUser;

function signIn() {
  act(() => {
    useAuthStore.setState({ user: customer, accessToken: 'access-token' });
  });
}

describe('storefront support chat', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sockets.length = 0;
    socketTokens.length = 0;
    window.localStorage.clear();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isInitialized: true,
    });
  });

  afterEach(cleanup);

  it('makes no request and opens no socket until the visitor opens it', async () => {
    renderChat();
    await act(async () => {});
    expect(axiosApi.get).not.toHaveBeenCalled();
    expect(sockets).toHaveLength(0);
  });

  it('asks for a name before the first message and starts the conversation', async () => {
    const user = userEvent.setup();
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation: null } });
    vi.mocked(axiosApi.post).mockResolvedValue({ data: { conversation } });
    renderChat();

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await user.type(await screen.findByLabelText('Message'), 'Do you deliver?');
    await user.click(screen.getByRole('button', { name: 'Start chat' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Please enter your name (at least 2 characters).',
    );
    expect(axiosApi.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Your name'), ' Aidar ');
    await user.click(screen.getByRole('button', { name: 'Start chat' }));

    expect(axiosApi.post).toHaveBeenCalledWith('/support/conversation', {
      name: 'Aidar',
      message: 'Do you deliver?',
    });
    expect(await screen.findByText('Do you deliver?')).toBeTruthy();
    expect(window.localStorage.getItem('support-chat:active')).toBe('1');
    // Live updates start only once there is a conversation.
    expect(sockets).toHaveLength(1);
    expect(sockets[0].connect).toHaveBeenCalled();
  });

  it('shows replies pushed over the socket once, and keeps failed messages for a retry', async () => {
    const user = userEvent.setup();
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation } });
    renderChat();
    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await screen.findByText('Do you deliver?');

    const reply = {
      id: 'm2',
      conversationId: 'conv-1',
      sender: 'MANAGER',
      authorName: 'Aigul',
      body: 'Yes, tomorrow.',
      createdAt: '2026-12-22T10:01:00.000Z',
    };
    await act(async () => {
      sockets[0].handlers.get('support:message')?.({
        conversationId: 'conv-1',
        message: reply,
      });
      sockets[0].handlers.get('support:message')?.({
        conversationId: 'conv-1',
        message: reply,
      });
    });
    expect(screen.getAllByText('Yes, tomorrow.')).toHaveLength(1);

    vi.mocked(axiosApi.post).mockRejectedValueOnce(new Error('offline'));
    await user.type(screen.getByLabelText('Message'), 'Great{Enter}');
    expect(await screen.findByText('Not sent.')).toBeTruthy();

    vi.mocked(axiosApi.post).mockResolvedValueOnce({
      data: { ...reply, id: 'm3', sender: 'CUSTOMER', body: 'Great' },
    });
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(axiosApi.post).toHaveBeenLastCalledWith(
      '/support/conversation/messages',
      { body: 'Great' },
    );
    await vi.waitFor(() => expect(screen.queryByText('Not sent.')).toBeNull());
    expect(screen.getAllByText('Great')).toHaveLength(1);
  });

  it('shows unread replies to a returning visitor without opening the chat', async () => {
    window.localStorage.setItem('support-chat:active', '1');
    vi.mocked(axiosApi.get).mockResolvedValue({
      data: { conversation: { ...conversation, unreadCount: 2 } },
    });
    renderChat();
    expect(
      await screen.findByRole('button', {
        name: 'Open support chat, 2 new messages',
      }),
    ).toBeTruthy();
    expect(sockets).toHaveLength(0);
  });

  it('waits for the session to be restored before asking anything', async () => {
    window.localStorage.setItem('support-chat:active', '1');
    useAuthStore.setState({ isInitialized: false });
    renderChat();
    await act(async () => {});
    expect(axiosApi.get).not.toHaveBeenCalled();
  });

  it('writes under the account name when signed in, without a name field', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: customer, accessToken: 'access-token' });
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation: null } });
    vi.mocked(axiosApi.post).mockResolvedValue({
      data: { conversation: { ...conversation, visitorName: 'Ruslan' } },
    });
    renderChat();

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    expect(
      (await screen.findByText(/You are writing as/)).textContent,
    ).toContain('Ruslan');
    expect(screen.queryByLabelText('Your name')).toBeNull();

    await user.type(screen.getByLabelText('Message'), 'Do you deliver?');
    await user.click(screen.getByRole('button', { name: 'Start chat' }));

    expect(axiosApi.post).toHaveBeenCalledWith('/support/conversation', {
      message: 'Do you deliver?',
    });
    await screen.findByText('Do you deliver?');
    // The account's chat has its own hint and a token-authenticated socket.
    expect(window.localStorage.getItem('support-chat:active:user-1')).toBe('1');
    expect(window.localStorage.getItem('support-chat:active')).toBeNull();
    expect(socketTokens).toEqual(['access-token']);
  });

  it('switches between the guest chat and the account chat on sign-in and sign-out', async () => {
    const user = userEvent.setup();
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation } });
    renderChat();

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    expect(await screen.findByText('Do you deliver?')).toBeTruthy();

    // Signed in: a fresh chat for the account, nothing of the guest chat.
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation: null } });
    signIn();
    expect(screen.queryByText('Do you deliver?')).toBeNull();
    // The old guest socket is closed.
    expect(sockets[0].disconnect).toHaveBeenCalled();

    // Signed out again: the guest chat of this browser is back.
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation } });
    act(() => {
      useAuthStore.setState({ user: null, accessToken: null });
    });
    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    expect(await screen.findByText('Do you deliver?')).toBeTruthy();
  });

  it('reconnects with a fresh token after the server closes an expired socket', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: customer, accessToken: 'access-token' });
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { conversation } });
    renderChat();

    await user.click(screen.getByRole('button', { name: 'Open support chat' }));
    await screen.findByText('Do you deliver?');
    const socket = sockets[0];
    expect(socket.connect).toHaveBeenCalledTimes(1);
    const loads = vi.mocked(axiosApi.get).mock.calls.length;

    await act(async () => {
      socket.handlers.get('disconnect')?.('io server disconnect');
    });

    // A REST call refreshes the token, then the same socket reconnects.
    await vi.waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(2));
    expect(vi.mocked(axiosApi.get).mock.calls.length).toBeGreaterThan(loads);
  });
});
