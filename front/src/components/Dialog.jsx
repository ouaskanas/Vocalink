import { useLayoutEffect, useRef } from 'react';

// Focus: not on the first button: a stray Enter could decline a call or leave a conference.
const open = (dialog) => {
  dialog.showModal();
  dialog.focus();
};

// The browser's own modal: keeps the focus inside and closes with Escape. Without `onClose`, it cannot be dismissed.
function Dialog({ label, className = 'dialog', onClose, children }) {
  const ref = useRef(null);
  // Layout effect: closing before the element is removed gives the focus back to where it was.
  useLayoutEffect(() => {
    const dialog = ref.current;
    open(dialog);
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} tabIndex={-1} className={className} aria-label={label}
      onCancel={(e) => {
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose?.();
      }}
      onClose={(e) => {
        // The browser may close it despite the above, after repeated presses of Escape.
        const dialog = ref.current;
        if (!dialog || e.target !== dialog || dialog.open) return;
        if (onClose) onClose();
        else open(dialog);
      }}
      onKeyDown={(e) => {
        // Events also come up from a dialog opened inside this one: leave those alone.
        if (e.key === 'Escape' && !onClose && e.target.closest('dialog') === ref.current) e.preventDefault();
      }}
      onClick={(e) => { if (e.target === ref.current) onClose?.(); }}>
      {children}
    </dialog>
  );
}

export default Dialog;
