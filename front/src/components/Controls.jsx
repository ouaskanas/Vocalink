import { Gauge, Mic, MicOff, Video, VideoOff } from 'lucide-react';

export function Control({ icon, label, tone = '', active, ...props }) {
  const Icon = icon;
  return (
    <button type="button" className={`control ${tone} ${active ? 'active' : ''}`} aria-pressed={active} {...props}>
      <span className="control-icon"><Icon size={23} aria-hidden="true" /></span>
      {label}
    </button>
  );
}

// Shared by calls and conferences. Highlighted when something is off or limited.
export function MediaControls({ muted, camera, saveData, disabled, controller }) {
  return (
    <>
      <Control icon={muted ? MicOff : Mic} label={muted ? 'Unmute' : 'Mute'} active={muted} disabled={disabled}
        onClick={() => controller.toggleMute()} />
      <Control icon={camera ? Video : VideoOff} label={camera ? 'Stop video' : 'Start video'} active={!camera}
        disabled={disabled} onClick={() => controller.toggleCamera()} />
      <Control icon={Gauge} label="Save data" active={saveData} disabled={disabled}
        onClick={() => controller.toggleSaveData()} />
    </>
  );
}
