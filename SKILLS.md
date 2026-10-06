# Frontend and UI Guide

This guide records the frontend patterns currently present in the repository and the UI conventions to follow for future changes. Repository setup, API behavior, security, and validation commands are documented in [README.md](README.md) and [AGENTS.md](AGENTS.md).

## Verified frontend facts

- The frontend is a JavaScript React app built with Vite, React Router, Tailwind CSS, Axios, and `lucide-react`. It is under `frontend/`; its dependencies and scripts are declared in `frontend/package.json`.
- The global CSS in `frontend/src/index.css` asks for `Inter, system-ui, Avenir, Helvetica, Arial, sans-serif`. No Inter font file or font import is included in the frontend, so a system fallback may be used.
- `AuthPageLayout` (`frontend/src/components/auth/AuthPageLayout.jsx`) defines the login split: indigo branding panel (`bg-indigo-900`) and a light-gray form area (`bg-gray-50`). `LoginPage.jsx` is the primary reference for login inputs, buttons, labels, errors, and focus styling.
- Common login styles include white inputs with `border-gray-200`, `rounded-xl`, and an indigo focus ring; indigo primary buttons; `text-gray-900` headings; `text-gray-700` labels; `text-gray-500` helper text; and red error text on a pale red background. These are examples observed in the login flow, not design tokens enforced by a component library.
- Existing reusable frontend pieces include `AuthPageLayout`, `PasswordInput`, `PasswordChecklist`, `OtpInput`, `ForgotPasswordSteps`, `FullPageLoader`, `ProtectedRoute`, and `GuestRoute`. Reusable authentication state is in `AuthProvider` and `useAuth`; `useForgotPassword` is the current shared feature hook. Use a component when it fits rather than assuming every page must use the authentication layout.
- The Tailwind config defines `animate-auth-in` (250 ms), `animate-fade-in` (200 ms), `animate-pop-in` (250 ms), and `animate-step-in` (250 ms). It has no Tailwind plugins configured.
- Page-level API modules live in `frontend/src/api/`; the shared Axios instance is `frontend/src/api/axios.js`. `errorMessage` in `frontend/src/utils/errorMessage.js` converts API errors for display.

## Conventions for new or changed UI

- Keep the existing indigo, white, and neutral-gray visual direction. Use existing Tailwind utilities and shared components where they fit; avoid adding a second visual system for one page.
- Build layouts that remain readable and usable at narrow and wide viewport sizes. Keep wide tables inside a horizontally scrollable region instead of making the whole page overflow; let long names wrap and keep numeric columns consistently aligned.
- Use semantic headings, labels, table headers, and button elements. Give controls accessible names, preserve keyboard operation, and show a visible focus state. Do not communicate state by color alone.
- Represent the actual workflow states in the UI: loading, empty, no matches, success, and recoverable errors where applicable. Keep retry or reset controls clear when the corresponding action exists.
- Render values returned by the API. Do not add fabricated student, course, grade, financial, or summary data to make a screen look populated. Do not convert a missing value into zero unless the API or domain explicitly defines that default.
- Keep requests in the existing API modules and use the shared Axios client. Use the existing `errorMessage` helper for API-facing errors where appropriate.
- Preserve existing authorization and business rules in the API. A React route guard controls navigation and presentation; it does not replace backend authorization.
- Do not impose a particular tab layout, academic classification, or meaning for a field in a presentation-only change. Confirm domain rules from the backend implementation or ask when they are unclear.

## Gaps and possible follow-up (not implemented)

- The frontend API base URL is currently hard-coded to `http://localhost:5000/api`; there is no `VITE_*` API URL setting. Making this configurable would require an explicit code change.
- `LoginPage.jsx` uses `animate-in fade-in slide-in-from-top-2` on its error panel. Those utilities are not defined in the project Tailwind config, and no animation plugin is configured. The `animate-*` names listed above are the custom animations that are defined here.
- Automated frontend component or browser tests are not currently declared. See [AGENTS.md](AGENTS.md) for the verified test commands and current coverage.
