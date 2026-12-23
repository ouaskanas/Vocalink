import { useCallback, useEffect, useState } from 'react';
import { LogOut, Users } from 'lucide-react';
import Avatar from '../components/Avatar';
import Brand from '../components/Brand';
import CallPanel from '../components/CallPanel';
import ConferencePanel from '../components/ConferencePanel';
import ContactPicker from '../components/ContactPicker';
import ConversationList from '../components/ConversationList';
import MessagePane from '../components/MessagePane';
import Toasts from '../components/Toasts';
import { useCall } from '../service/useCall';
import { useConference } from '../service/useConference';
import { useChat } from '../service/useChat';

function ChatPage() {
  const [notice, setNotice] = useState('');
  const [picking, setPicking] = useState(false);
  const { socket, session, me, logout, connected, error, loaded, conversations, unread, active, safetyCode, thread,
    select, addContact, send, loadOlder } = useChat();
  const { call, controller } = useCall({ socket, myId: me.id, conversations, onNotice: setNotice });
  const { conference, invitations, conferenceController } =
    useConference({ socket, session, conversations, onNotice: setNotice });
  const callContact = call && conversations.find((c) => c.id === call.conversationId)?.contact;
  const closeNotice = useCallback(() => setNotice(''), []);

  const unreadTotal = Object.values(unread).reduce((sum, count) => sum + count, 0);
  useEffect(() => {
    document.title = unreadTotal > 0 ? `(${unreadTotal}) Vocalink` : 'Vocalink';
    return () => { document.title = 'Vocalink'; };
  }, [unreadTotal]);

  return (
    <div className="chat">
      {(!connected || error) && (
        <p className="banner" role="status">{connected ? error : 'Connecting to Vocalink…'}</p>
      )}

      {/* On small screens, shows either the list or the open conversation. */}
      <div className="chat-columns">
        <aside className={`sidebar ${active ? 'is-hidden-small' : ''}`}>
          <div className="sidebar-head">
            <h1><Brand /></h1>
            <button className="button quiet small" disabled={!connected || !conferenceController}
              onClick={() => setPicking(true)}><Users size={17} aria-hidden="true" />Conference</button>
          </div>
          <ConversationList me={me} loaded={loaded} conversations={conversations} activeId={active?.id} unread={unread}
            onSelect={select} onAddContact={addContact} />
          <div className="sidebar-foot">
            <Avatar person={me} size={36} />
            <strong className="truncate">{me.username}</strong>
            <button className="icon-button" onClick={logout} aria-label="Log out" title="Log out"><LogOut size={19} /></button>
          </div>
        </aside>
        <main className={`pane ${active ? '' : 'is-hidden-small'}`}>
          {active ? (
            <MessagePane key={active.id} me={me} contact={active.contact} safetyCode={safetyCode} thread={thread}
              connected={connected} onBack={() => select(null)} onSend={send} onLoadOlder={loadOlder}
              onCall={(video) => controller.start(active.id, video)} />
          ) : (
            <div className="empty">
              <h2>Pick up a conversation</h2>
              <p>Choose someone on the left to write or call, or start a conference with several people.</p>
            </div>
          )}
        </main>
      </div>

      <Toasts notice={call || conference ? '' : notice} onCloseNotice={closeNotice}
        invitations={conference ? [] : invitations} me={me} controller={conferenceController} />
      {picking && (
        <ContactPicker title="New conference" action="Start" conversations={conversations.filter((c) => c.key)}
          onCancel={() => setPicking(false)}
          onSubmit={(ids) => { setPicking(false); conferenceController.start(ids); }} />
      )}
      {conference && (
        <ConferencePanel conference={conference} conversations={conversations} notice={notice}
          controller={conferenceController} />
      )}
      {callContact && <CallPanel call={call} contact={callContact} notice={notice} controller={controller} />}
    </div>
  );
}

export default ChatPage;
