// The Oxford-style button (square, no shadow; see UI.md), with the same props as ui/Button so a page can switch by
// changing its import. primary = navy commit, secondary = outlined, danger = maroon. size "sm" for buttons in rows.
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300',
  secondary: 'border border-[#75818a] bg-white text-ink hover:bg-indigo-50 disabled:text-muted disabled:hover:bg-white',
  danger: 'bg-maroon text-white hover:bg-[#721f28] disabled:opacity-50',
};
const SIZES = { md: 'min-h-11 px-5 text-[15px]', sm: 'min-h-9 px-3 text-sm' };

export default function OxfordButton({
  variant = 'primary', size = 'md', type = 'button', loading = false, loadingText, icon: Icon, fullWidth = false,
  disabled, children, ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-sm font-semibold transition-colors disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${VARIANTS[variant] || VARIANTS.primary}`}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : Icon && <Icon aria-hidden="true" className="h-4 w-4" />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
