import { describe, expect, it } from 'vitest';
import { mergeMessages, upsertConversation } from '@/lib/supportApi';
import { notificationHref } from '@/lib/notificationsApi';
import type {
  SupportConversationSummary,
  SupportMessage,
} from '@/lib/supportApi';

const message = (id: string, createdAt: string): SupportMessage => ({
  id,
  conversationId: 'c',
  sender: 'CUSTOMER',
  authorName: null,
  body: id,
  createdAt,
});

const summary = (
  id: string,
  lastMessageAt: string,
  status: 'OPEN' | 'CLOSED' = 'OPEN',
): SupportConversationSummary => ({
  id,
  visitorName: id,
  status,
  createdAt: lastMessageAt,
  lastMessageAt,
  assignedManager: null,
  lastMessage: null,
  unread: false,
});

describe('support chat helpers', () => {
  it('merges pushed and fetched messages by id in time order', () => {
    const merged = mergeMessages(
      [
        message('b', '2026-12-22T10:01:00Z'),
        message('a', '2026-12-22T10:00:00Z'),
      ],
      [
        message('b', '2026-12-22T10:01:00Z'),
        message('c', '2026-12-22T10:02:00Z'),
      ],
    );
    expect(merged.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the list sorted by activity and drops items of the other status', () => {
    let list = [summary('a', '2026-12-22T10:00:00Z')];
    list = upsertConversation(
      list,
      summary('b', '2026-12-22T11:00:00Z'),
      'OPEN',
    );
    expect(list.map(({ id }) => id)).toEqual(['b', 'a']);
    list = upsertConversation(
      list,
      summary('b', '2026-12-22T12:00:00Z', 'CLOSED'),
      'OPEN',
    );
    expect(list.map(({ id }) => id)).toEqual(['a']);
  });

  it('links notifications to the order or the conversation', () => {
    expect(
      notificationHref({
        id: 'n',
        type: 'ORDER_CREATED',
        entityId: 'o1',
        data: {},
        readAt: null,
        createdAt: '',
      }),
    ).toBe('/admin/orders/o1');
    expect(
      notificationHref({
        id: 'n',
        type: 'SUPPORT_MESSAGE',
        entityId: 'c 1',
        data: {},
        readAt: null,
        createdAt: '',
      }),
    ).toBe('/admin/support?conversation=c%201');
  });
});
