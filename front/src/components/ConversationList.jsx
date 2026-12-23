import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { shortDate } from '../service/messageGroups';
import Avatar from './Avatar';

const preview = (lastMessage, myId) => {
  if (!lastMessage) return 'No messages yet';
  const text = lastMessage.text ?? 'Unreadable message';
  return lastMessage.senderId === myId ? `You: ${text}` : text;
};

function ConversationList({ me, loaded, conversations, activeId, unread, onSelect, onAddContact }) {
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = await onAddContact(username.trim());
    setError(problem ?? '');
    if (!problem) setUsername('');
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="add-contact">
        <div className="add-contact-row">
          <input className="input" placeholder="Add a contact by username" aria-label="Username to contact" required
            autoComplete="off" value={username}
            onChange={(e) => { setUsername(e.target.value); setError(''); }} />
          <button className="icon-button" aria-label="Add contact" title="Add contact"><UserPlus size={20} /></button>
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
      </form>

      {loaded && conversations.length === 0 ? (
        <div className="empty">
          <h2>No contacts yet</h2>
          <p>Ask someone for their exact username, then add them above. Yours is <strong>{me.username}</strong>.</p>
        </div>
      ) : (
        <ul className="conversations">
          {conversations.map(({ id, contact, lastMessage }) => (
            <li key={id}>
              <button type="button" onClick={() => onSelect(id)} aria-current={id === activeId}
                className={`conversation ${unread[id] > 0 ? 'unread' : ''}`}>
                <Avatar person={contact} online={contact.online} />
                <span className="conversation-text">
                  <strong className="truncate">{contact.username}</strong>
                  <span className="conversation-preview truncate">{preview(lastMessage, me.id)}</span>
                </span>
                <span className="conversation-side">
                  <span className="conversation-time">{lastMessage && shortDate(lastMessage.createdAt)}</span>
                  {unread[id] > 0 && (
                    <span className="badge" aria-label={`${unread[id]} unread`}>{unread[id]}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default ConversationList;
