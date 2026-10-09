import { useEffect } from 'react';
import { X } from 'lucide-react';

function ModalDialog({ children, onClose, title = 'Details' }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 animate-pop-in"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-xl font-bold text-gray-900 mb-4">{title}</h3>
        <div className="animate-step-in">
          {children}
        </div>
      </div>
    </div>
  );
}

export default function Modal({ open, onClose, children, title }) {
  if (!open) return null;
  return <ModalDialog onClose={onClose} title={title}>{children}</ModalDialog>;
}
