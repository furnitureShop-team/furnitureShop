import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import AdminSupportPage from '../src/app/[locale]/admin/support/page';
import enMessages from '../src/messages/en.json';

vi.mock('@/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

let search = new URLSearchParams();
const replace = vi.fn((href: string) => {
  search = new URLSearchParams(href.split('?')[1] ?? '');
});
vi.mock('next/navigation', () => ({ useSearchParams: () => search }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace }) }));

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Set<Handler>>();
const socket = {
  on: (event: string, handler: Handler) => {
    handlers.set(event, (handlers.get(event) ?? new Set()).add(handler));
  },
  off: (event: string, handler: Handler) =>
    handlers.get(event)?.delete(handler),
};
const emit = (event: string, payload: unknown) =>
  handlers.get(event)?.forEach((handler) => handler(payload));

vi.mock('@/providers/StaffRealtimeProvider', () => ({
  useStaffRealtime: () => ({ socket, connectionId: 1 }),
}));

const summary = {
  id: '11111111-1111-4111-8111-111111111111',
  visitorName: 'Aidar',
  status: 'OPEN',
  createdAt: '2026-12-22T10:00:00.000Z',
  lastMessageAt: '2026-12-22T10:00:00.000Z',
  assignedManager: null,
  lastMessage: {
    body: 'Do you deliver?',
    sender: 'CUSTOMER',
    createdAt: '2026-12-22T10:00:00.000Z',
  },
  unread: true,
};

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <AdminSupportPage />
    </NextIntlClientProvider>,
  );
}

describe('admin support page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    handlers.clear();
    search = new URLSearchParams();
    vi.mocked(axiosApi.get).mockImplementation(async (url: string) => {
      if (url === '/support/conversations') {
        return { data: { items: [summary], nextCursor: null } };
      }
      if (url.endsWith('/messages')) {
        return {
          data: {
            hasMore: false,
            messages: [
              {
                id: 'm1',
                conversationId: summary.id,
                sender: 'CUSTOMER',
                authorName: null,
                body: 'Do you deliver?',
                createdAt: summary.lastMessageAt,
              },
            ],
          },
        };
      }
      return { data: summary };
    });
    vi.mocked(axiosApi.post).mockResolvedValue({ data: undefined });
  });

  afterEach(cleanup);

  it('lists conversations and updates them from pushed messages', async () => {
    renderPage();
    expect(await screen.findByText('Aidar')).toBeTruthy();
    expect(screen.getByText('New')).toBeTruthy();
    // Let the page finish its effects (socket listener, loaded list) before
    // the push: on a slow runner the message could otherwise arrive first.
    await act(async () => {});

    await act(async () => {
      emit('support:message', {
        conversationId: summary.id,
        message: {
          id: 'm2',
          conversationId: summary.id,
          sender: 'CUSTOMER',
          authorName: null,
          body: 'Hello?',
          createdAt: '2026-12-22T10:05:00.000Z',
        },
      });
    });
    expect(await screen.findByText('Hello?')).toBeTruthy();
  });

  it('opens a conversation, marks it read and sends a reply', async () => {
    const user = userEvent.setup();
    search = new URLSearchParams({ conversation: summary.id });
    renderPage();

    expect(await screen.findByLabelText('Reply to the customer')).toBeTruthy();
    expect(axiosApi.post).toHaveBeenCalledWith(
      `/support/conversations/${summary.id}/read`,
    );

    vi.mocked(axiosApi.post).mockResolvedValueOnce({
      data: {
        id: 'm3',
        conversationId: summary.id,
        sender: 'MANAGER',
        authorName: 'Aigul',
        body: 'Yes, tomorrow',
        createdAt: '2026-12-22T10:06:00.000Z',
      },
    });
    await user.type(
      screen.getByLabelText('Reply to the customer'),
      'Yes, tomorrow{Enter}',
    );
    expect(axiosApi.post).toHaveBeenCalledWith(
      `/support/conversations/${summary.id}/messages`,
      { body: 'Yes, tomorrow' },
    );
    expect(await screen.findByText('Yes, tomorrow')).toBeTruthy();
  });
});
