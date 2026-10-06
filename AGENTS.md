# Repository Instructions

Project setup and environment details are in [README.md](README.md). Frontend styling and interaction guidance is in [SKILLS.md](SKILLS.md). Do not copy their full contents into feature docs; link to the relevant guide instead.

## Verified project facts

- This repository has separate `frontend/` and `backend/` npm packages and no root `package.json` or root npm scripts. The package manifests and lockfiles are the source of truth for dependencies.
- Frontend: React/Vite, Tailwind, React Router, Axios, and `lucide-react`. Backend: Express 5 and Mongoose. See the README for the installed version snapshot and setup.
- Backend route modules are mounted by `backend/src/routes/index.js`; `backend/src/app.js` mounts that router at `/api`, followed by not-found and error middleware.
- Backend data access is not uniformly split into services: some controllers query models directly, while other operations use services. Preserve the local feature's established pattern instead of treating a proposed layering as existing architecture.
- Backend errors are returned as JSON `{ message }`. Controllers commonly validate inputs directly and use `httpError`; Mongoose schema validation also applies. There is no declared Joi/Zod/Express-validator package.
- Frontend guards in `ProtectedRoute` and `GuestRoute` are navigation/UI controls. Enforce authentication, role permissions, and user-specific data scope in backend routes/controllers as well.

## Conventions for changes

- Keep changes within the relevant application and layer. Preserve API shapes, persisted data, authentication cookie behavior, authorization, and domain calculations unless the task explicitly changes them.
- Use `frontend/src/api/` and the shared Axios client for frontend requests. Keep route access rules in the existing route guards; do not treat those guards as backend security.
- Follow the feature's existing backend pattern. Use `requireAuth` and `requireRole` where endpoint permissions require them, and scope self-service data using the authenticated `req.user` rather than a caller-supplied identity.
- Return expected API errors through the existing `httpError` / `errorHandler` convention. Preserve `{ message }` response shape. Keep request checks in step with model validation; there is no common validation-library convention to assume.
- Do not read, print, commit, or copy values from local `.env` files. Use `backend/.env.example` as the variable-name reference and keep credentials out of documentation and logs.
- **The normal seed command is destructive.** `npm run seed` deletes all collections represented by the Mongoose model registry in the database named by `MONGO_URI`, then inserts only its seed data subset. Never run it against shared or valuable data. Use a disposable local database and run `npm run seed:check` first; the dry run validates documents and does not connect to or write to MongoDB.
- Do not describe a planned tool, environment setting, route, component, or architecture as implemented. Label unimplemented ideas as proposals and update this guide when the implementation changes.

## Verified commands

Run commands from the named application directory; there is no root command wrapper.

| Directory | Command | Verified purpose |
| --- | --- | --- |
| `backend/` | `npm run dev` | Start the API with nodemon; connects to MongoDB first |
| `backend/` | `npm start` | Start the API normally; connects to MongoDB first |
| `backend/` | `npm test` | Run Node's built-in test runner (`node --test`) |
| `backend/` | `npm run seed:check` | Build and validate seed documents without database access |
| `backend/` | `npm run seed` | Destructive full modeled-collection reset, then seed |
| `frontend/` | `npm run dev` | Start Vite's development server |
| `frontend/` | `npm run lint` | Run ESLint |
| `frontend/` | `npm run build` | Build the frontend for production |
| `frontend/` | `npm run preview` | Preview a production build |

## Validation expectations

- Frontend changes: run `npm run lint` and `npm run build` from `frontend/`.
- Backend changes: run relevant tests with `npm test` from `backend/`. The current automated backend coverage is one `node:test` file for course-history classification; the frontend has no test script or test files.
- For backend changes that need runtime verification, with valid local environment settings and MongoDB available, start the backend and check `GET /api/health`. This endpoint reports both API status and MongoDB connection state.
- For seed-data changes, run `npm run seed:check` before any authorized seed write. The normal seed command's destructive behavior remains subject to the boundary above.

## Known gaps (not implemented)

- Frontend API configuration is currently a hard-coded local URL; no `VITE_*` API URL variable exists. Do not configure or document one as if it already works.
- Automated frontend tests and a general backend test suite do not exist. Add coverage with an explicitly chosen test setup if a task requires it; the existing backend command uses Node's built-in runner.
