// The app's button, Oxford style (square, no shadow; see UI.md and oxford.js):
// primary = navy commit, secondary = outlined, danger = maroon, link = underlined navy text button.
// size "sm" is the compact version for buttons inside table rows.
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'rounded-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300',
  secondary: 'rounded-sm border border-[#75818a] bg-white text-ink hover:bg-indigo-50 disabled:text-muted disabled:hover:bg-white',
  danger: 'rounded-sm bg-maroon text-white hover:bg-[#721f28] disabled:opacity-50',
  link: 'text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 disabled:opacity-50 disabled:no-underline',
};

const SIZES = { md: 'min-h-11 px-5 text-[15px]', sm: 'min-h-9 px-3 text-sm' };

export default function Button({
  variant = 'primary', size = 'md', type = 'button', loading = false, loadingText, icon: Icon, fullWidth = false,
  disabled, children, ...rest
}) {
  const link = variant === 'link';
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`flex items-center justify-center gap-2 font-semibold transition-colors disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${link ? `min-h-11 ${size === 'sm' ? 'text-sm' : 'text-[15px]'}` : SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${VARIANTS[variant] || VARIANTS.primary}`}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : Icon && <Icon aria-hidden="true" className="h-4 w-4" />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
