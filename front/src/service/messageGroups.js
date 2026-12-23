const GROUP_GAP = 5 * 60 * 1000;

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

export function dayLabel(iso, now = new Date()) {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return 'Today';
  if (dayKey(date) === dayKey(yesterday)) return 'Yesterday';
  return date.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export const timeLabel = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function shortDate(iso, now = new Date()) {
  const label = dayLabel(iso, now);
  if (label === 'Today') return timeLabel(iso);
  return label === 'Yesterday' ? label : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// Adds what the display needs: `day` when a new day starts, `first` and `last` of a run by the same person.
export function groupMessages(messages, now) {
  const follows = (message, previous) =>
    previous !== undefined
    && previous.senderId === message.senderId
    && dayKey(new Date(previous.createdAt)) === dayKey(new Date(message.createdAt))
    && new Date(message.createdAt) - new Date(previous.createdAt) < GROUP_GAP;

  return messages.map((message, i) => {
    const previous = messages[i - 1];
    const newDay = !previous || dayKey(new Date(previous.createdAt)) !== dayKey(new Date(message.createdAt));
    return {
      ...message,
      day: newDay ? dayLabel(message.createdAt, now) : null,
      first: !follows(message, previous),
      last: messages[i + 1] === undefined || !follows(messages[i + 1], message),
    };
  });
}
