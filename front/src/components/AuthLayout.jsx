import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import Brand from './Brand';

const LEVELS = [22, 48, 30, 74, 52, 92, 40, 66, 28, 56, 82, 36, 18];

export function PasswordField({ hint, ...props }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="field">
      <label htmlFor="password">Password</label>
      <div className="field-password">
        <input id="password" className="input" type={visible ? 'text' : 'password'} required
          aria-describedby={hint && 'password-hint'} {...props} />
        <button type="button" className="icon-button" onClick={() => setVisible(!visible)}
          aria-label={visible ? 'Hide password' : 'Show password'}><Icon size={20} /></button>
      </div>
      {hint && <p id="password-hint" className="field-hint">{hint}</p>}
    </div>
  );
}

export function TextField({ id, label, ...props }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" required {...props} />
    </div>
  );
}

function AuthLayout({ title, action, busyAction, onSubmit, footer, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit();
    } catch (err) {
      setBusy(false);
      setError(err.response?.data?.message || 'The server cannot be reached. Try again in a moment.');
    }
  };

  return (
    <div className="auth">
      <aside className="auth-story">
        <div className="wave" aria-hidden="true">
          {LEVELS.map((level, i) => (
            <span key={i} style={{ '--level': `${level}%`, '--delay': `${i * -0.37}s` }} />
          ))}
        </div>
        <p>Talk freely. Nobody else is listening.</p>
        <p>Messages, calls and conferences are encrypted on your device. The server cannot read or hear them.</p>
      </aside>
      <main>
        <form className="auth-form" style={{ minHeight: '100%' }} onSubmit={handleSubmit}>
          <Brand />
          <h1>{title}</h1>
          {children}
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="button" disabled={busy}>{busy ? busyAction : action}</button>
          <p>{footer}</p>
        </form>
      </main>
    </div>
  );
}

export default AuthLayout;
