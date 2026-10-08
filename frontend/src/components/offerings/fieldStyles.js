// Compact versions of the login-page inputs (white, border-gray-200, rounded-xl, indigo focus ring)
// for dense rows such as meetings and instructors, where the full-size FormFields would be too tall.
export const inputClass = (error) => `block w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 transition-all focus:border-transparent focus:outline-none focus:ring-2 disabled:bg-gray-100 ${
  error ? 'border-red-300 focus:ring-red-500' : 'border-gray-200 focus:ring-indigo-500'
}`;

export const labelClass = 'block text-sm font-semibold text-gray-700';

// Icon-only row action (edit / delete); always pair with an aria-label.
export const iconButtonClass = (tone = 'gray') => `rounded-lg p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 ${
  tone === 'red' ? 'text-gray-400 hover:bg-red-50 hover:text-red-600' : 'text-gray-400 hover:bg-indigo-50 hover:text-indigo-600'
}`;

// Small text button, e.g. "Add instructor".
export const linkButtonClass = 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent';
