import { useEffect, useRef, useState } from 'react';
import { CircleStop, LogOut, MicOff, UserPlus } from 'lucide-react';
import Avatar from './Avatar';
import ContactPicker from './ContactPicker';
import { Control, MediaControls } from './Controls';
import Dialog from './Dialog';

const PHASES = {
  connecting: 'Connecting…',
  connected: 'End-to-end encrypted',
  reconnecting: 'Reconnecting…',
};

// Attaching through LiveKit lets it know the displayed size, and so choose the quality.
function Media({ as: tag, track, ...props }) {
  const Tag = tag;
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    track.attach(element);
    return () => track.detach(element);
  }, [track]);
  return <Tag ref={ref} autoPlay playsInline {...props} />;
}

function Tile({ participant }) {
  const { id, name, isLocal, audio, video, muted, speaking, paused } = participant;
  const label = isLocal ? `${name} (you)` : name;
  return (
    <div className={`tile ${speaking ? 'speaking' : ''}`}>
      {audio && <Media as="audio" track={audio} />}
      {video && !paused
        ? <Media as="video" track={video} muted className={isLocal ? 'mirrored' : ''} aria-label={`Video of ${label}`} />
        : <Avatar person={{ id, username: name }} size={84} />}
      <span className="tile-name">
        {muted && <MicOff size={15} role="img" aria-label="Muted" />}
        <span className="truncate">{label}{paused && ', video paused: weak connection'}</span>
      </span>
    </div>
  );
}

function ConferencePanel({ conference, conversations, notice, controller }) {
  const { phase, isHost, participants, invited, muted, camera, saveData } = conference;
  const [inviting, setInviting] = useState(false);
  const present = participants.map((p) => p.id);
  const invitable = conversations.filter((c) => c.key && !invited.includes(c.id) && !present.includes(c.contact.id));
  const ready = phase !== 'connecting';

  return (
    <Dialog className="stage" label="Conference">
      <header className="stage-head">
        <h2>Conference{ready && `, ${participants.length} ${participants.length > 1 ? 'people' : 'person'}`}</h2>
        <p role="status">{PHASES[phase]}</p>
        {notice && <p role="alert">{notice}</p>}
      </header>
      <div className="tiles">
        {participants.map((p) => <Tile key={p.id} participant={p} />)}
      </div>
      <div className="controls">
        <MediaControls muted={muted} camera={camera} saveData={saveData} disabled={!ready} controller={controller} />
        {isHost && <Control icon={UserPlus} label="Invite" disabled={!ready} onClick={() => setInviting(true)} />}
        <Control icon={LogOut} label="Leave" tone={isHost ? '' : 'danger'} onClick={() => controller.leave()} />
        {isHost && <Control icon={CircleStop} label="End for all" tone="danger" onClick={() => controller.end()} />}
      </div>
      {inviting && (
        <ContactPicker title="Invite to the conference" action="Invite" conversations={invitable}
          onCancel={() => setInviting(false)}
          onSubmit={(ids) => { setInviting(false); controller.invite(ids); }} />
      )}
    </Dialog>
  );
}

export default ConferencePanel;
