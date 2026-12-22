import axiosApi from '@/axios';

export interface SupportMessage {
  id: string;
  conversationId: string;
  sender: 'CUSTOMER' | 'MANAGER';
  authorName: string | null;
  body: string;
  createdAt: string;
}

export interface SupportMessagePage {
  messages: SupportMessage[];
  hasMore: boolean;
}

export type SupportStatus = 'OPEN' | 'CLOSED';

export interface VisitorConversation extends SupportMessagePage {
  id: string;
  visitorName: string;
  status: SupportStatus;
  managerLastReadAt: string | null;
  unreadCount: number;
}

export interface SupportConversationSummary {
  id: string;
  visitorName: string;
  status: SupportStatus;
  createdAt: string;
  lastMessageAt: string;
  assignedManager: { id: string; name: string } | null;
  lastMessage: {
    body: string;
    sender: SupportMessage['sender'];
    createdAt: string;
  } | null;
  unread: boolean;
}

export const SUPPORT_NAME_LIMITS = { min: 2, max: 60 } as const;
export const SUPPORT_MESSAGE_MAX_LENGTH = 2000;

// ---------- visitor ----------

export async function getVisitorConversation() {
  const { data } = await axiosApi.get<{
    conversation: VisitorConversation | null;
  }>('/support/conversation');
  return data.conversation;
}

/** A signed-in customer passes no name: the account's name is used. */
export async function startConversation(
  name: string | undefined,
  message: string,
) {
  const { data } = await axiosApi.post<{ conversation: VisitorConversation }>(
    '/support/conversation',
    name ? { name, message } : { message },
  );
  return data.conversation;
}

export async function sendVisitorMessage(body: string) {
  const { data } = await axiosApi.post<SupportMessage>(
    '/support/conversation/messages',
    { body },
  );
  return data;
}

export async function getOlderVisitorMessages(before: string) {
  const { data } = await axiosApi.get<SupportMessagePage>(
    '/support/conversation/messages',
    { params: { before } },
  );
  return data;
}

export async function markVisitorConversationRead() {
  await axiosApi.post('/support/conversation/read');
}

// ---------- staff ----------

export async function getSupportConversations(
  status?: SupportStatus,
  cursor?: string,
) {
  const { data } = await axiosApi.get<{
    items: SupportConversationSummary[];
    nextCursor: string | null;
  }>('/support/conversations', { params: { status, cursor } });
  return data;
}

export async function getSupportConversation(id: string) {
  const { data } = await axiosApi.get<SupportConversationSummary>(
    `/support/conversations/${encodeURIComponent(id)}`,
  );
  return data;
}

export async function getSupportMessages(id: string, before?: string) {
  const { data } = await axiosApi.get<SupportMessagePage>(
    `/support/conversations/${encodeURIComponent(id)}/messages`,
    { params: before ? { before } : undefined },
  );
  return data;
}

export async function sendManagerMessage(id: string, body: string) {
  const { data } = await axiosApi.post<SupportMessage>(
    `/support/conversations/${encodeURIComponent(id)}/messages`,
    { body },
  );
  return data;
}

export async function markSupportConversationRead(id: string) {
  await axiosApi.post(`/support/conversations/${encodeURIComponent(id)}/read`);
}

export async function updateSupportConversation(
  id: string,
  update: { status?: SupportStatus; assignedToMe?: true },
) {
  const { data } = await axiosApi.patch<SupportConversationSummary>(
    `/support/conversations/${encodeURIComponent(id)}`,
    update,
  );
  return data;
}

// ---------- shared helpers ----------

/** Adds messages by id (a pushed copy and the POST response are one). */
export function mergeMessages(
  current: SupportMessage[],
  incoming: SupportMessage[],
): SupportMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** Inserts or replaces a conversation, newest activity first. */
export function upsertConversation(
  list: SupportConversationSummary[],
  item: SupportConversationSummary,
  status?: SupportStatus,
): SupportConversationSummary[] {
  const rest = list.filter(({ id }) => id !== item.id);
  if (status && item.status !== status) return rest;
  return [item, ...rest].sort(
    (a, b) =>
      b.lastMessageAt.localeCompare(a.lastMessageAt) ||
      b.id.localeCompare(a.id),
  );
}
