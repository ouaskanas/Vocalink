// A stable colour per person, from their id.
// The multiplication spreads neighbouring ids apart.
const hue = (id) => ([...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7) * 137) % 360;

function Avatar({ person, size = 44, online = false, className = '' }) {
  return (
    <span className={`avatar ${className}`} style={{ '--size': `${size}px`, '--hue': hue(person.id) }}>
      <span aria-hidden="true">{[...person.username][0]}</span>
      {online && <span className="avatar-status" role="img" aria-label="Online" />}
    </span>
  );
}

export default Avatar;
