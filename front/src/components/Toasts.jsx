import { useEffect } from 'react';
import { X } from 'lucide-react';
import Avatar from './Avatar';

const NOTICE_DURATION = 8000;

function Notice({ text, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, NOTICE_DURATION);
    return () => clearTimeout(timer);
  }, [text, onClose]);
  return (
    <div className="toast">
      <span className="toast-text">{text}</span>
      <button type="button" className="icon-button" aria-label="Dismiss" onClick={onClose}><X size={18} /></button>
    </div>
  );
}

function Invitation({ invitation, me, controller }) {
  const { host } = invitation;
  const mine = host.id === me.id;
  return (
    <div className="toast">
      <Avatar person={host} size={38} />
      <span className="toast-text beside">
        {mine ? 'Your conference is still open' : <><strong>{host.username}</strong> invites you to a conference</>}
      </span>
      <div className="toast-actions">
        <button className="button small" onClick={() => controller.join(invitation, true)}>Join with video</button>
        <button className="button quiet small" onClick={() => controller.join(invitation, false)}>Audio only</button>
        {!mine && (
          <button className="button quiet small" onClick={() => controller.decline(invitation)}>Decline</button>
        )}
      </div>
    </div>
  );
}

function Toasts({ notice, onCloseNotice, invitations, me, controller }) {
  return (
    <div className="toasts" role="status">
      {invitations.map((i) => <Invitation key={i.conferenceId} invitation={i} me={me} controller={controller} />)}
      {notice && <Notice text={notice} onClose={onCloseNotice} />}
    </div>
  );
}

export default Toasts;
