import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import API, { SERVER_URL } from './api';
import { useAuth } from './authContext';
import { conversationKey, decryptMessage, encryptMessage, safetyCode } from './crypto';
import { isTrustedKey } from './keyPins';

const ACK_TIMEOUT = 5000;

const errorText = (err) => err.response?.data?.message || 'Server unreachable';

const lastActivity = (c) => c.lastMessage?.createdAt ?? c.createdAt;
const byActivity = (a, b) => lastActivity(b).localeCompare(lastActivity(a));

const upsertConversation = (list, conversation) =>
  [conversation, ...list.filter((c) => c.id !== conversation.id)].sort(byActivity);

// Ids grow with time: merging and sorting on them removes duplicates between history and live messages.
const mergeMessages = (current = [], incoming) => {
  const byId = new Map([...current, ...incoming].map((m) => [m.id, m]));
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
};

// Adds the shared key, or null when the contact's public key cannot be trusted.
const withKey = (conversation, session) => {
  const { contact } = conversation;
  let key = null;
  if (isTrustedKey(session.user.id, contact)) {
    try {
      key = conversationKey(contact.publicKey, session.identity.privateKey);
    } catch {
      // Malformed public key: treated as untrusted.
    }
  }
  return { ...conversation, key };
};

// `text` is null when the message cannot be authenticated.
const decrypted = (message, key) => {
  try {
    return { ...message, text: decryptMessage(message.content, key, message) };
  } catch {
    return { ...message, text: null };
  }
};

export function useChat() {
  const { user: session, logout } = useAuth();
  const { token } = session;
  const myId = session.user.id;

  const [connected, setConnected] = useState(false);
  // Changes at each (re)connection, when anything may have been missed.
  const [connectionId, setConnectionId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState(null);
  // Messages stay encrypted in the state. conversationId -> { items, loaded, hasMore }
  const [threads, setThreads] = useState({});
  const [unread, setUnread] = useState({});
  const [error, setError] = useState('');

  const [socket, setSocket] = useState(null);
  const activeIdRef = useRef(null);

  const addMessages = useCallback((conversationId, incoming, page) => {
    setThreads((prev) => {
      const thread = prev[conversationId];
      return {
        ...prev,
        [conversationId]: { ...thread, ...page, items: mergeMessages(thread?.items, incoming) },
      };
    });
  }, []);

  useEffect(() => {
    const created = io(SERVER_URL, { auth: { token } });
    setSocket(created);

    created.on('connect', async () => {
      setConnected(true);
      setThreads({});
      setConnectionId(created.id);
      try {
        const { data } = await API.get('/conversations');
        setConversations(data.map((c) => withKey(c, session)).sort(byActivity));
        setLoaded(true);
        setError('');
      } catch (err) {
        setError(errorText(err));
      }
    });
    created.on('disconnect', () => setConnected(false));
    created.on('connect_error', (err) => {
      // Expired or invalid token: back to the login page.
      if (err.message === 'Unauthorized') logout();
    });

    created.on('conversation', (conversation) =>
      setConversations((prev) => upsertConversation(prev, withKey(conversation, session))));

    created.on('presence', ({ userId, online }) =>
      setConversations((prev) => prev.map((c) =>
        c.contact.id === userId ? { ...c, contact: { ...c.contact, online } } : c)));

    created.on('newMessage', (message) => {
      const { conversationId } = message;
      addMessages(conversationId, [message]);
      setConversations((prev) => prev
        .map((c) => (c.id === conversationId ? { ...c, lastMessage: message } : c))
        .sort(byActivity));
      if (message.senderId !== myId && conversationId !== activeIdRef.current) {
        setUnread((prev) => ({ ...prev, [conversationId]: (prev[conversationId] ?? 0) + 1 }));
      }
    });

    return () => created.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const loadPage = useCallback(async (conversationId, before) => {
    try {
      const { data } = await API.get(`/conversations/${conversationId}/messages`, { params: { before } });
      addMessages(conversationId, data.messages, { loaded: true, hasMore: data.hasMore });
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }, [addMessages]);

  const activeLoaded = Boolean(threads[activeId]?.loaded);
  useEffect(() => {
    if (activeId && connectionId && !activeLoaded) loadPage(activeId);
  }, [activeId, connectionId, activeLoaded, loadPage]);

  const select = (conversationId) => {
    activeIdRef.current = conversationId;
    setActiveId(conversationId);
    setUnread((prev) => ({ ...prev, [conversationId]: 0 }));
  };

  const active = conversations.find((c) => c.id === activeId);
  const activeKey = active?.key;
  const activeThread = threads[activeId];

  const thread = useMemo(() => activeThread && {
    ...activeThread,
    items: activeThread.items.map((m) => decrypted(m, activeKey)),
  }, [activeThread, activeKey]);

  const readableConversations = useMemo(() => conversations.map((c) => ({
    ...c,
    lastMessage: c.lastMessage && decrypted(c.lastMessage, c.key),
  })), [conversations]);

  // Both return an error text, or nothing when it worked.
  const addContact = async (username) => {
    try {
      const { data } = await API.post('/conversations', { username });
      setConversations((prev) => upsertConversation(prev, withKey(data, session)));
      select(data.id);
    } catch (err) {
      return errorText(err);
    }
  };

  const send = async (text) => {
    try {
      const content = encryptMessage(text, active.key, { conversationId: activeId, senderId: myId });
      const reply = await socket
        .timeout(ACK_TIMEOUT)
        .emitWithAck('chatMessage', { conversationId: activeId, content });
      return reply.ok ? undefined : reply.error;
    } catch {
      return 'No answer from the server, the message may not have been sent';
    }
  };

  return {
    socket,
    session,
    me: session.user,
    logout,
    connected,
    error,
    loaded,
    conversations: readableConversations,
    unread,
    active,
    safetyCode: activeKey && safetyCode(session.identity.publicKey, active.contact.publicKey),
    thread,
    select,
    addContact,
    send,
    loadOlder: () => loadPage(activeId, threads[activeId].items[0].id),
  };
}
