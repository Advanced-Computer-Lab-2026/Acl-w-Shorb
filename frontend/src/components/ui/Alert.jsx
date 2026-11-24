// Coloured message box: errors, notices, warnings and success messages.
// Errors use role="alert" so screen readers announce them as soon as they appear.
const VARIANTS = {
  error: 'bg-red-50/60 border-l-4 border-maroon text-maroon',
  warning: 'bg-amber-50 border-l-4 border-amber-500 text-amber-800',
  success: 'bg-green-50 border-l-4 border-green-500 text-green-700',
  notice: 'bg-indigo-50 text-indigo-700',
};

export default function Alert({ variant = 'error', icon: Icon, children }) {
  if (!children) return null;
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 p-3 rounded-md text-sm animate-fade-in ${VARIANTS[variant]}`}
    >
      {Icon && <Icon className="w-4 h-4 mt-0.5 shrink-0" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
