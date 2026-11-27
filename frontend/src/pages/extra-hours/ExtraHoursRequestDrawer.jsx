import { useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import './ExtraHoursRequestDrawer.css';

export default function ExtraHoursRequestDrawer({ label, onClose, children, preview, onPreviewClosed, reveal = 0 }) {
  const dialogRef = useRef(null);
  const [closing, setClosing] = useState(false);
  const isPreview = Boolean(preview);

  useLayoutEffect(() => {
    if (isPreview) return;
    const dialog = dialogRef.current;
    if (dialog.open) dialog.close();
    dialog.showModal();
    return () => dialog.close();
  }, [isPreview]);

  const close = () => setClosing(true);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      open={isPreview || undefined}
      inert={isPreview}
      data-preview={isPreview || undefined}
      data-returning={preview?.returning || undefined}
      style={{ '--drawer-reveal': `${preview?.distance ?? reveal}px` }}
      className="extra-hours-request-drawer bg-white text-ink"
      data-closing={closing || undefined}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'extra-hours-drawer-return') onPreviewClosed();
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
