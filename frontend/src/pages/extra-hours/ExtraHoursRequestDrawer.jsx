import { useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import './ExtraHoursRequestDrawer.css';

export default function ExtraHoursRequestDrawer({ label, onClose, children }) {
  const dialogRef = useRef(null);
  const [closing, setClosing] = useState(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const close = () => setClosing(true);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      className="extra-hours-request-drawer bg-white text-ink"
      data-closing={closing || undefined}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget && event.animationName === 'extra-hours-drawer-out') onClose();
      }}
    >
      <div className="extra-hours-request-drawer__scroll flex h-full flex-col overflow-y-auto overscroll-contain">
        <div className="extra-hours-request-drawer__top">
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center border border-[#c9d3e2] text-indigo-600 hover:bg-canvas"
            aria-label="Close request"
            onClick={close}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        {children(close)}
      </div>
    </dialog>
  );
}
