import type { SupportMessage } from './supportApi';

/** Messages grouped by local calendar day, for date separators in chats. */
export function groupMessagesByDay(messages: SupportMessage[]) {
  const groups: { day: string; date: Date; messages: SupportMessage[] }[] = [];
  for (const message of messages) {
    const date = new Date(message.createdAt);
    const day = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const last = groups[groups.length - 1];
    if (last?.day === day) last.messages.push(message);
    else groups.push({ day, date, messages: [message] });
  }
  return groups;
}

export function initials(name: string) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('');
  return letters.toUpperCase() || '?';
}
