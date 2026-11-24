// Shared class names for the Oxford-style pages (square controls, thin rules, navy actions; see UI.md).
// Inputs and selects: 44px tall, 2px corners, a grey border that is darker than the dividing rules.
export const controlClass = (error = false) => `block min-h-11 w-full rounded-sm border bg-white px-3 text-[15px] text-ink placeholder:text-muted/70 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 disabled:bg-canvas disabled:text-muted ${
  error ? 'border-maroon' : 'border-[#75818a]'
}`;

export const fieldLabelClass = 'block text-sm font-semibold text-ink';

// Underlined navy text link / text button (the app's quiet secondary action).
export const textLinkClass = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline';

// Square buttons for a page's main commit (navy) and its alternative (outlined).
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-5 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
export const primaryButtonClass = `${button} bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300`;
export const secondaryButtonClass = `${button} border border-[#75818a] bg-white text-ink hover:bg-indigo-50 disabled:text-muted disabled:hover:bg-white`;
