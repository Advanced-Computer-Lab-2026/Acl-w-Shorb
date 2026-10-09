# Copilot instructions for frontend UI work

Use these instructions when creating or changing user-facing pages and components in `frontend/`.

## Read the project guidance first

- Read the root [SKILLS.md](../SKILLS.md) for verified frontend styling, reusable components, and UI conventions.
- Read [AGENTS.md](../AGENTS.md) for project structure, data/auth boundaries, and validation commands.
- Inspect the page and neighboring components involved in the request. Use `frontend/src/pages/LoginPage.jsx` and `frontend/src/components/auth/AuthPageLayout.jsx` as the visual reference; do not assume every page should use the login layout.
- Before showing data, inspect its API module, response shape, and backend authorization. Ask rather than inventing field meanings or business rules when they are unclear.

## Build a clear, consistent interface

- Use the existing React, React Router, Tailwind CSS, Axios, and `lucide-react` stack. Reuse existing components when they fit; avoid adding dependencies or a new design system for a single screen.
- Follow the app's indigo, white, and neutral-gray visual direction. The login reference uses an indigo branding area, gray page/form backgrounds, dark headings, muted helper text, rounded white inputs with subtle borders, visible indigo focus rings, and indigo primary buttons.
- Establish a clear order: page title and primary action, key summary or context, then the main content. Prefer readable spacing and restrained borders over excessive cards, shadows, gradients, charts, or decoration.
- Design for narrow and wide screens. Keep the whole page within the viewport; contain necessary horizontal scrolling inside wide tables. Let long labels wrap and align numeric columns consistently.
- Use real semantic structure: headings in order, associated labels, buttons for actions, links for navigation, and proper table captions/headers. Give icon-only controls accessible names. Keep controls keyboard-operable and visibly focused; do not rely on color alone to express status.
- Include honest loading, empty, no-results, and error states where relevant. Keep retry, clear, and reset actions explicit when available. Do not display missing values as zero unless the data contract defines that default.
- Render actual API data. Do not add mock students, transactions, courses, grades, totals, or other invented records to make a screen look finished.

## Preserve the application contract

- Put frontend requests in the relevant module under `frontend/src/api/` and reuse `frontend/src/api/axios.js`. Its API URL is currently hard-coded; do not invent a `VITE_*` setting as though it already exists.
- Use `errorMessage` from `frontend/src/utils/errorMessage.js` for API errors where appropriate.
- Preserve existing route and backend permissions. `ProtectedRoute` is a navigation guard, not a security boundary; do not replace or bypass server authorization or authenticated-user scoping.
- Keep academic, financial, and workflow calculations in their existing data layer. A presentation change must not silently redefine them or infer facts from labels such as "current," "remaining," or "eligible."
- Do not impose tabs, cards, a particular table structure, or other page architecture unless the task or existing feature calls for it.

## Verify changes

From `frontend/`, run `npm run lint` and `npm run build`. If browser inspection is available, review the result at wide and narrow widths and exercise the main controls and page states. There is currently no frontend test script; see [AGENTS.md](../AGENTS.md) for backend test guidance. Do not change application behavior just to satisfy documentation or assumed conventions.
