import { useState } from 'react';
import Avatar from './Avatar';
import Dialog from './Dialog';

// `conversations`: those that can be chosen.
function ContactPicker({ title, action, conversations, onSubmit, onCancel }) {
  const [chosen, setChosen] = useState([]);

  const toggle = (id) =>
    setChosen((prev) => (prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, id]));

  return (
    <Dialog label={title} onClose={onCancel}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(chosen); }}>
        <h2>{title}</h2>
        {conversations.length === 0 && <p style={{ marginTop: '0.6rem' }}>Everyone you know is already invited, or you have no contacts yet.</p>}
        <ul className="picker-list">
          {conversations.map(({ id, contact }) => (
            <li key={id}>
              <label>
                <Avatar person={contact} online={contact.online} size={38} />
                <span className="truncate">{contact.username}</span>
                <input type="checkbox" checked={chosen.includes(id)} onChange={() => toggle(id)} />
              </label>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button type="button" className="button quiet" onClick={onCancel}>Cancel</button>
          <button className="button" disabled={chosen.length === 0}>{action}</button>
        </div>
      </form>
    </Dialog>
  );
}

export default ContactPicker;
