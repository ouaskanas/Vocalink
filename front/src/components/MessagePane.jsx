import { Fragment, useMemo, useState } from 'react';
import { ArrowLeft, Phone, SendHorizontal, ShieldCheck, Video } from 'lucide-react';
import { groupMessages, timeLabel } from '../service/messageGroups';
import Avatar from './Avatar';
import SafetyDialog from './SafetyDialog';

const MAX_LENGTH = 4000;

function MessagePane({ me, contact, safetyCode, thread, connected, onBack, onSend, onLoadOlder, onCall }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  const messages = useMemo(() => groupMessages(thread?.items ?? []), [thread]);
  const canSend = connected && safetyCode && !sending && draft.trim() !== '';
  const canCall = connected && safetyCode && contact.online;

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    const problem = await onSend(draft.trim());
    setSending(false);
    setError(problem ?? '');
    // Keep the text if it failed, and anything typed while it was being sent.
    if (!problem) setDraft((current) => (current === draft ? '' : current));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleLoadOlder = async () => {
    setLoadingOlder(true);
    await onLoadOlder();
    setLoadingOlder(false);
  };

  const callTitle = (label) => (contact.online ? label : `${contact.username} is offline`);

  return (
    <>
      <header className="pane-head">
        <button type="button" className="icon-button only-small" aria-label="Back to conversations" onClick={onBack}>
          <ArrowLeft size={22} />
        </button>
        <Avatar person={contact} online={contact.online} size={40} />
        <div className="pane-title">
          <h2 className="truncate">{contact.username}</h2>
          <p>{contact.online ? 'Online' : 'Offline'}</p>
        </div>
        {safetyCode && (
          <button type="button" className="icon-button" aria-label="Verify encryption" title="Verify encryption"
            onClick={() => setVerifying(true)}><ShieldCheck size={21} /></button>
        )}
        <button type="button" className="icon-button" disabled={!canCall} aria-label="Call" title={callTitle('Call')}
          onClick={() => onCall(false)}><Phone size={20} /></button>
        <button type="button" className="icon-button" disabled={!canCall} aria-label="Video call"
          title={callTitle('Video call')} onClick={() => onCall(true)}><Video size={22} /></button>
      </header>
      {!safetyCode && (
        <p className="key-alert" role="alert">
          The security key of {contact.username} has changed or is invalid. Someone may be trying to intercept
          your messages, so sending is blocked.
        </p>
      )}
      {verifying && safetyCode && (
        <SafetyDialog contact={contact} safetyCode={safetyCode} onClose={() => setVerifying(false)} />
      )}

      <div className="messages">
        <div className="messages-inner">
          {!thread?.loaded && <p className="messages-note">Loading messages…</p>}
          {thread?.loaded && messages.length === 0 && (
            <div className="empty">
              <Avatar person={contact} size={72} />
              <h2>Say hello to {contact.username}</h2>
              <p>Only the two of you can read what is written here.</p>
            </div>
          )}
          {thread?.hasMore && (
            <button type="button" className="button quiet small" style={{ alignSelf: 'center' }}
              disabled={loadingOlder} onClick={handleLoadOlder}>Load older messages</button>
          )}
          {messages.map((m) => {
            const mine = m.senderId === me.id ? 'mine' : '';
            return (
              <Fragment key={m.id}>
                {m.day && <p className="day">{m.day}</p>}
                <div className={`bubble ${mine} ${m.first ? 'first' : ''} ${m.last ? 'last' : ''}`}>
                  {m.text ?? <em>Unreadable message: it may have been altered.</em>}
                </div>
                {m.last && <time className={`bubble-time ${mine}`} dateTime={m.createdAt}>{timeLabel(m.createdAt)}</time>}
              </Fragment>
            );
          })}
        </div>
      </div>

      <form className="composer" onSubmit={(e) => { e.preventDefault(); handleSend(); }}>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="composer-row">
          <textarea className="input" rows={1} maxLength={MAX_LENGTH} autoFocus
            placeholder={`Message ${contact.username}`} aria-label="Message"
            value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={handleKeyDown} />
          <button className="icon-button filled" disabled={!canSend} aria-label="Send">
            <SendHorizontal size={20} />
          </button>
        </div>
      </form>
    </>
  );
}

export default MessagePane;
