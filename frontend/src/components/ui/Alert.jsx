// Flat message: errors, notices, warnings and success messages (Oxford style, see UI.md).
// No tinted box: a 2px rule on the left in the tone colour, ink text, and the optional icon in the tone colour.
// Errors use role="alert" so screen readers announce them as soon as they appear.
const VARIANTS = {
  error: { rule: 'border-maroon', icon: 'text-maroon' },
  warning: { rule: 'border-[#9a6700]', icon: 'text-[#9a6700]' },
  success: { rule: 'border-[#2f6b3f]', icon: 'text-[#2f6b3f]' },
  notice: { rule: 'border-indigo-600', icon: 'text-indigo-600' },
};

export default function Alert({ variant = 'error', icon: Icon, children }) {
  if (!children) return null;
  const tone = VARIANTS[variant] || VARIANTS.error;
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 border-l-2 py-1.5 pl-3 pr-1 text-sm leading-relaxed text-ink animate-fade-in ${tone.rule}`}
    >
      {Icon && <Icon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${tone.icon}`} />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
