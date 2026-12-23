import { useEffect, useMemo, useRef, useState } from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { LEVELS } from '../service/callQuality';
import { useRingtone } from '../service/useRingtone';
import Avatar from './Avatar';
import { Control, MediaControls } from './Controls';
import Dialog from './Dialog';

const PHASES = {
  outgoing: 'Calling…',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
};

const formatDuration = (seconds) => {
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, '0'));
  const hours = Math.floor(seconds / 3600);
  return (hours ? [hours, ...parts] : parts).join(':');
};

function Duration() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return formatDuration(seconds);
}

function Media({ as: tag, stream, ...props }) {
  const Tag = tag;
  const ref = useRef(null);
  useEffect(() => {
    ref.current.srcObject = stream;
  }, [stream]);
  return <Tag ref={ref} autoPlay playsInline {...props} />;
}

function CallPanel({ call, contact, notice, controller }) {
  const { phase, video, camera, muted, level, saveData, remoteCamera, remoteAudio, remoteVideo } = call;
  const incoming = phase === 'incoming';
  const connected = phase === 'connected';
  const showRemote = remoteVideo && remoteCamera === 'on';
  // Stays true while reconnecting, so that the duration does not start again.
  const [answered, setAnswered] = useState(false);
  if (connected && !answered) setAnswered(true);
  useRingtone(incoming);
  const preview = useMemo(() => camera && new MediaStream([camera]), [camera]);

  return (
    <Dialog className="stage" label={`Call with ${contact.username}`}>
      <div className="stage-body">
        {remoteAudio && <Media as="audio" stream={remoteAudio} />}
        {showRemote && (
          <Media as="video" stream={remoteVideo} muted className="call-video" aria-label={`Video of ${contact.username}`} />
        )}
        <div className={`call-info ${showRemote ? 'over-video' : ''}`}>
          {!showRemote && <Avatar person={contact} size={112} className={incoming || phase === 'outgoing' ? 'ringing' : ''} />}
          <h2>{contact.username}</h2>
          <p role="status">{incoming ? `Incoming ${video ? 'video' : 'voice'} call` : PHASES[phase]}</p>
          {answered && <p hidden={!connected}><Duration /></p>}
          {connected && camera && level !== null && (
            <p>
              {level === 0
                ? 'Weak connection: your video is paused to keep the sound'
                : `Your video: up to ${LEVELS[level].name}`}
            </p>
          )}
          {connected && remoteCamera === 'paused' && (
            <p>Weak connection: the video of {contact.username} is paused</p>
          )}
          {notice && <p role="alert">{notice}</p>}
        </div>
        {preview && <Media as="video" stream={preview} muted className="call-preview" aria-label="Your video" />}
      </div>

      <div className="controls">
        {incoming ? (
          <>
            <Control icon={PhoneOff} label="Decline" tone="danger" onClick={() => controller.hangUp()} />
            <Control icon={Phone} label={video ? 'Audio only' : 'Answer'} tone={video ? '' : 'accept'}
              onClick={() => controller.accept(false)} />
            {video && <Control icon={Video} label="Answer" tone="accept" onClick={() => controller.accept(true)} />}
          </>
        ) : (
          <>
            <MediaControls muted={muted} camera={camera} saveData={saveData} controller={controller} />
            <Control icon={PhoneOff} label="Hang up" tone="danger" onClick={() => controller.hangUp()} />
          </>
        )}
      </div>
    </Dialog>
  );
}

export default CallPanel;
