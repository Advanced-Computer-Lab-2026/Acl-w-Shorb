// The app's button. "primary" is the exact Sign In / Send code button from the auth pages.
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-400 shadow-lg shadow-indigo-200',
  secondary: 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 disabled:text-gray-400',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-400 shadow-lg shadow-red-200',
};

// size "sm" is the compact version for buttons inside table rows.
const SIZES = { md: 'py-3 px-4 rounded-xl', sm: 'py-1.5 px-3 text-sm rounded-lg' };

export default function Button({
  variant = 'primary', size = 'md', type = 'button', loading = false, loadingText, icon: Icon, fullWidth = false,
  disabled, children, ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`flex items-center justify-center gap-2 ${SIZES[size] || SIZES.md} font-semibold active:scale-[0.98] transition-all disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${fullWidth ? 'w-full' : ''} ${VARIANTS[variant]}`}
      {...rest}
    >
      {loading ? <Loader2 className={`${size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} animate-spin`} /> : Icon && <Icon className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
