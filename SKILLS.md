# Project Skills and Development Guide: ACL w Shorb

This file is the project-level reference for setup, architecture, implementation patterns, and validation. Keep it aligned with the codebase when commands or conventions change.

## Project Layout

- `backend/`: Express 5 API, MongoDB/Mongoose models, authentication, seed scripts, and services.
- `frontend/`: Vite, React 19, React Router, Tailwind CSS, and Axios client.
- `backend/src/routes/`: API route composition and feature routes.
- `backend/src/controllers/`: Request handlers and orchestration.
- `backend/src/services/`: Reusable business integrations such as email and OTP handling.
- `backend/src/models/`: Mongoose schemas. Shared model behavior belongs in `_shared.js`.
- `frontend/src/api/`: Axios API modules.
- `frontend/src/context/`: Application-wide React context, especially authentication.
- `frontend/src/hooks/`: Reusable stateful UI logic.
- `frontend/src/components/`: Reusable UI and route guards.
- `frontend/src/pages/`: Page-level components.

## Local Setup

Prerequisites:

- Node.js with npm.
- A running MongoDB instance or MongoDB connection string.

Install dependencies in both applications:

```text
cd backend
npm install

cd ../frontend
npm install
```

Create `backend/.env` with the required local values:

```text
MONGO_URI=mongodb://127.0.0.1:27017/acl-w-shorb
JWT_SECRET=use-a-long-local-secret
PORT=5000
CLIENT_URL=http://localhost:5173
SMTP_USER=
SMTP_PASS=
SEED_PASSWORD=Password123!
NODE_ENV=development
```

`SMTP_USER` and `SMTP_PASS` are optional in development. When they are absent, password-reset email content is printed in the backend terminal. Do not commit `.env` files or real credentials.

## Development Commands

Run each application from its own directory:

| App | Command | Purpose |
| --- | --- | --- |
| Backend | `npm run dev` | Start the API with nodemon |
| Backend | `npm start` | Start the API normally |
| Backend | `npm run seed` | Seed development data |
| Backend | `npm run seed:check` | Preview seed changes without writing |
| Frontend | `npm run dev` | Start the Vite development server |
| Frontend | `npm run build` | Create a production build |
| Frontend | `npm run lint` | Run ESLint |
| Frontend | `npm run preview` | Preview the production build |

The backend normally runs on `http://localhost:5000`. The frontend normally runs on `http://localhost:5173`.

## API and Authentication

- API routes are mounted under `/api`.
- Health check: `GET /api/health`.
- Authentication routes are mounted under `/api/auth`.
- CORS uses `CLIENT_URL` and enables credentials.
- The frontend Axios instance uses `http://localhost:5000/api` and `withCredentials: true`.
- Authentication uses an httpOnly cookie containing a JWT. Preserve cookie credentials on authenticated requests.
- Keep unknown-route handling and the centralized error handler last in the Express middleware chain.
- Validate request input in controllers or shared validation utilities and return consistent HTTP errors through the existing error helpers.
- Keep protected and guest-only page access in `ProtectedRoute` and `GuestRoute`; do not duplicate auth checks in individual pages.

### Swap and slot-change routes

- `GET /api/swap-requests/eligible` — Req 36, normal students.
- `POST /api/swap-requests/:id/complete` — Req 37, normal students.
- `GET /api/swap-requests/mine` — Req 38, normal students.
- `PATCH /api/swap-requests/:id/withdraw` — Req 39, normal students.
- `POST /api/slot-change-requests` — Req 40, advising students.

## Backend Patterns

- Mount feature routers in `backend/src/routes/index.js`.
- Keep route declarations small; put request orchestration in controllers.
- Put reusable business operations and external integrations in services.
- Use `auth.js` for authentication middleware and `errorHandler.js` for API error handling.
- Use Mongoose models for persistence and reuse the shared model helpers in `_shared.js`.
- Keep `server.js` responsible for environment loading, database connection, and starting the listener. Keep the Express app importable for tests.

## Frontend Patterns

- Use `AuthProvider` and `useAuth` for global authentication state.
- Keep API calls in `src/api/` rather than calling Axios directly from pages.
- Extract multi-step or state-heavy behavior into hooks, such as `useForgotPassword`.
- Prefer reusable components for inputs, loaders, route guards, and authentication UI.
- Keep user-facing error conversion in `src/utils/errorMessage.js`.
- Use `lucide-react` for interface icons where an icon is appropriate.

## UI Style Guide

The current visual direction is an institutional indigo theme:

| Usage | Tailwind Class |
| --- | --- |
| Primary brand | `bg-indigo-900` |
| Primary action | `bg-indigo-600` |
| Secondary highlight | `text-indigo-300` |
| Main background | `bg-white` |
| Form background | `bg-gray-50` |
| Heading text | `text-gray-900` |
| Helper text | `text-gray-500` |
| Error state | `text-red-700` with `bg-red-50` |

Use the existing typography, spacing, focus states, and component patterns before introducing new visual rules. The custom Tailwind animations are:

- `animate-fade-in`: 200ms opacity transition.
- `animate-pop-in`: 250ms opacity, translate, and scale transition.
- `animate-step-in`: 250ms opacity and horizontal transition.

Prioritize accessible contrast, visible focus states, responsive layouts, and controls that do not shift size during interaction.

## Validation Expectations

Before submitting frontend changes, run:

```text
cd frontend
npm run lint
npm run build
```

For backend changes, start the API and check `GET /api/health`. Run `npm run seed:check` before changing seed data. The backend currently has a placeholder test script and no automated test suite, so new backend behavior should include tests when a test framework is introduced.

## Change Guidelines

- Keep changes focused on the relevant app and layer.
- Preserve existing public API shapes and cookie behavior unless the change explicitly updates the contract.
- Do not commit secrets, generated build output, or local environment files.
- Update this guide when setup commands, environment variables, routes, or project conventions change.
