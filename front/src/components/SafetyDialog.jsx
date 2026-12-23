import Dialog from './Dialog';

function SafetyDialog({ contact, safetyCode, onClose }) {
  return (
    <Dialog label="Verify encryption" onClose={onClose}>
      <h2>Verify encryption</h2>
      <p style={{ marginTop: '0.6rem' }}>
        Compare this code with {contact.username}, in person or by phone. If you both see the same one, nobody is
        intercepting your messages or calls.
      </p>
      <div className="safety-code">
        {safetyCode.split(' ').map((group, i) => <span key={i}>{group}</span>)}
      </div>
      <div className="dialog-actions">
        <button className="button" onClick={onClose}>Done</button>
      </div>
    </Dialog>
  );
}

export default SafetyDialog;
