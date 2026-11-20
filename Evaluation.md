# USMS: Technical Evaluation Guide

**University Schedule Management System. GUC CSEN704 Advanced Computer Lab, Winter 2026**

This guide prepares the team for the technical questions a TA may ask during the evaluation. Each section has three parts:

- **the concept**, as you would explain it in an exam;
- **how we used it in USMS**, with real file names and code from the project;
- **likely questions**, with short answers.

---

## 1. The Project in One Page

USMS is a **MERN** web application, built from four parts:

| Letter | Technology | Role in USMS |
|---|---|---|
| **M** | **MongoDB** (Atlas, cloud) | The database. It stores users, courses, terms, offerings, schedules, transcripts and requests as JSON-like documents |
| **E** | **Express 5** (on Node.js) | The backend web framework. It receives HTTP requests and returns JSON |
| **R** | **React 19** (built with Vite) | The frontend. It runs in the browser and draws every page |
| **N** | **Node.js** | The JavaScript runtime that runs the backend |

The app has four kinds of user:

| Role | Main features |
|---|---|
| **Student** (normal or advising) | Views their schedule, registered courses, academic history and transcript; normal students swap schedules; advising students submit preferences and have a wallet |
| **Advisor** | Views advising students, their schedules, histories and preferences |
| **Coordinator** | Manages the student directory, advisors and schedule templates (study groups); assigns students to groups |
| **Administrator** | Manages user accounts, academic terms, the course catalogue and course offerings |

### Request flow

Every feature follows the same path:

```
React page → api/*.js (Axios) → HTTP request → Express route → middleware (auth, role)
→ controller → service (business rules) → Mongoose model → MongoDB
← JSON response ← (or { message } with an error status)
```

### Folder structure

| Folder | Contents |
|---|---|
| `backend/src/routes/` | One file per feature area. Each file maps URLs to controllers |
| `backend/src/controllers/` | Thin request handlers: read the input, call a service, send the response |
| `backend/src/services/` | Business logic, e.g. seat counting, clash detection, workflow status |
| `backend/src/models/` | Mongoose schemas, one per collection |
| `backend/src/middleware/` | `auth.js` (login and role checks) and `errorHandler.js` |
| `backend/src/constants/index.js` | Every status and enum value, so no string is typed by hand |
| `frontend/src/api/` | One Axios module per feature |
| `frontend/src/pages/` | Pages, grouped by role |
| `frontend/src/components/` | Shared UI: dialogs, tables, the schedule grid, layout |
| `frontend/src/hooks/` | Custom hooks that load and manage data |
| `frontend/src/context/` | The logged-in user (`AuthProvider`) |

**Q: Why MERN?** One language (JavaScript) is used on both ends. MongoDB documents look like the JSON the frontend sends and receives. The tools are popular and well documented.

---

## 2. HTTP: How the Browser and the Server Talk

Everything between React and Express is **HTTP**, a request–response protocol. The client always starts: it sends a request, and the server sends back exactly one response.

### Parts of an HTTP request

1. **Method.** This says what kind of action the request is:
   | Method | Meaning | Example in USMS |
   |---|---|---|
   | `GET` | Read data; never changes anything | `GET /api/course-offerings?term=…` |
   | `POST` | Create something, or perform an action | `POST /api/auth/login`, `POST /api/course-offerings/:id/publish` |
   | `PATCH` | Change part of an existing record | `PATCH /api/terms/:id` |
   | `PUT` | Replace a record or setting | `PUT /api/students/:id/advisor` |
   | `DELETE` | Delete | `DELETE /api/course-offerings/:id/sections/:sectionId` |
2. **URL.** The path, e.g. `/api/students/123/academic-history`, plus an optional **query string**: `?major=CS&semester=5`.
3. **Headers.** Metadata about the request, e.g. `Content-Type: application/json`, `Cookie: token=…`.
4. **Body.** The data sent, usually JSON, e.g. `{ "email": "…", "password": "…" }`. GET requests have no body.

### Parts of an HTTP response

1. **Status code.** A number saying how it went. The ones we use:
   | Code | Meaning | When USMS sends it |
   |---|---|---|
   | 200 OK | Success | Most reads and updates |
   | 201 Created | Something new was saved | A new offering, slot or term |
   | 400 Bad Request | The input is invalid | Wrong date order, bad id, capacity of 0 |
   | 401 Unauthorized | Not logged in, or the session expired | No cookie, invalid token |
   | 403 Forbidden | Logged in, but not allowed | A student calling an admin route |
   | 404 Not Found | The record doesn't exist | Unknown course id |
   | 409 Conflict | The request clashes with the current state | Duplicate offering, room double-booked, deleting a slot that has students |
   | 500 Internal Server Error | A bug | Should never happen |
2. **Headers**, e.g. `Set-Cookie`, which is how the server gives the browser its login cookie.
3. **Body.** For us, always JSON. Success returns the data. Errors return `{ "message": "Human-readable reason" }`, which the frontend shows to the user.

### REST

Our API follows **REST** conventions:

- **URLs are nouns** (resources), and **methods are verbs**. For example, `GET /courses` lists courses, `POST /courses` creates one, and `PATCH /courses/:id` edits one.
- **Requests are stateless.** Each request carries everything the server needs; here, the auth cookie identifies the user.

**Q: What's the difference between 401 and 403?** 401 means "we don't know who you are": you're not logged in. 403 means "we know who you are, but you're not allowed".

**Q: What is CORS and why did we need it?** The frontend runs on `localhost:5173` and the backend on `localhost:5000`. Different ports count as different **origins**, and browsers block cross-origin requests unless the server allows them. In `app.js`:

```js
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
```

`credentials: true` allows cookies to be sent along with cross-origin requests.

---

## 3. Axios: Our HTTP Client

### What Axios is

Axios is a JavaScript library for sending HTTP requests from the browser. Without it we would use the browser's built-in `fetch()` (or the old `XMLHttpRequest`).

### Why Axios instead of plain fetch

| Plain `fetch` | Axios |
|---|---|
| You call `res.json()` yourself | The parsed JSON is ready in `response.data` |
| **It does not throw on 4xx/5xx.** A 404 still "succeeds"; you must check `res.ok` yourself | **It throws on any non-2xx status**, so one `catch` handles every error |
| Cookies need `credentials: 'include'` on every call | `withCredentials: true` is set once on the instance |
| The base URL is repeated in every call | `baseURL` is set once |
| Query strings are built by hand | `params: { term, status }` is turned into `?term=…&status=…` |
| JSON bodies need `JSON.stringify` plus a header | Objects are converted to JSON automatically |

The same login request, both ways:

```js
// Plain fetch
const res = await fetch('http://localhost:5000/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include',
  body: JSON.stringify({ email, password }),
});
if (!res.ok) throw new Error((await res.json()).message);
const user = await res.json();

// Axios (what we do)
const { data: user } = await api.post('/auth/login', { email, password });
```

### How we set it up: one instance (`frontend/src/api/axios.js`)

```js
const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  withCredentials: true, // send the httpOnly login cookie with every request
});
export default api;
```

### The rule: components never call Axios directly

Every feature has its own file in `frontend/src/api/`, e.g. `courseOfferingApi.js`:

```js
export const courseOfferingApi = {
  async list(params) {                       // GET /course-offerings?term=…&status=…
    const { data } = await api.get(base, { params });
    return data;
  },
  // create, update, delete, publish …
};
```

Pages call `courseOfferingApi.list(...)`, never `axios.get(...)`. The benefits:

- **One place per feature.** If a URL changes, only one file changes.
- **Readable pages.** Components describe *what* they need, not *how* to send HTTP.
- **One error rule.** When a call fails, we show `err.response.data.message`, the `{ message }` the backend sent. The shared helper `utils/errorMessage.js` reads it, with a fallback text.

**Q: How does the frontend show backend errors?** Axios throws. The `catch` reads `err.response.data.message`, and the page shows it in an alert or inside the dialog.

---

## 4. Backend: Node.js and Express

### Node.js

Node.js runs JavaScript outside the browser. It is **single-threaded with an event loop**: while one request waits for the database, Node handles other requests. That's why database calls use `async/await`, which doesn't block.

We use **ES modules** (`import`/`export`) instead of CommonJS (`require`). That's set by `"type": "module"` in `package.json`.

### Express

Express is a small web framework: you define **routes** and **middleware**.

```js
// backend/src/app.js
app.use(cors({ origin: CLIENT_URL, credentials: true }));
app.use(express.json());   // reads JSON bodies into req.body
app.use(cookieParser());   // reads cookies into req.cookies
app.use('/api', routes);   // every feature route lives under /api
app.use(notFound);         // unknown URL → 404 { message }
app.use(errorHandler);     // every thrown error → { message } + status (MUST be last)
```

`app.js` (the app) is kept separate from `server.js` (connect to the DB, then `listen` on port 5000). That way the tests can import the app without starting a server.

### Middleware

Middleware is a function `(req, res, next)` that runs **before** the route handler. It can read or change the request, end the request early, or call `next()` to continue.

Our auth guards are middleware (`backend/src/middleware/auth.js`):

```js
router.use(requireAuth, requireRole(E.ROLES.ADMINISTRATOR)); // every course-offering route
router.get('/:id/academic-history', requireAuth, requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), handler);
```

### Routes, then controllers, then services

- A **route** maps `METHOD + URL` to a controller (`routes/courseOfferingRoutes.js`).
- A **controller** is thin: read `req.params` / `req.body`, call a service, then `res.status(…).json(…)`.
- A **service** holds the real rules: clash detection, seat counting, workflow status. Rules live in services because several controllers reuse them.

### Error handling (Express 5)

**Express 5 forwards errors thrown in `async` handlers to the error middleware automatically.** Express 4 needed `try/catch` plus `next(err)` for that.

To fail on purpose, we use our own helper:

```js
throw httpError(409, `${course.code} already has an offering in ${term.name}`);
```

`errorHandler.js` turns every error into `{ message }` with the right status:

| Error | Status |
|---|---|
| Mongoose `ValidationError` | 400 |
| Invalid ObjectId (`CastError`) | 400 |
| Duplicate unique key (code `11000`) | 409 |
| Malformed JSON | 400 |
| Our `httpError` | Its own status |
| Anything else | Logged, then 500 "Something went wrong" (internals are never leaked) |

**Q: Why must the error handler be registered last?** Express runs middleware in order. An error handler (the one with 4 parameters) only receives errors that happen in middleware registered before it.

---

## 5. MongoDB and Mongoose

### MongoDB

MongoDB is a **NoSQL document database**. Data is stored as **documents** (JSON-like, stored as BSON) inside **collections**: `users`, `courses`, `courseofferings`, `sections`, `schedules` and so on. Every document has a unique `_id` (an **ObjectId**).

The database runs on **MongoDB Atlas** (the cloud). Each developer has their own database name in `MONGO_URI` (e.g. `usms_Yahia`), so nobody overwrites anyone else's data.

### Mongoose

Mongoose is an **ODM** (Object-Document Mapper). It adds **schemas** (field types, required fields, enums, defaults), validation, relationships and helper methods on top of MongoDB.

**Schemas and validation**

```js
capacity: { type: Number, required: true, min: 1 }
```

**References and `populate`.** A `Section` stores `offering: ObjectId` (a reference). `.populate('course', 'code name')` replaces the id with the real course document, like a join in SQL.

**Discriminators.** Users are stored in one collection, `users`:

```js
const Student = User.discriminator('Student', studentSchema); // kind: 'Student'
const Staff   = User.discriminator('Staff', staffSchema);     // kind: 'Staff' (advisor/coordinator/admin)
```

`Student` and `Staff` share the base fields (name, email, password hash, account status) and add their own (student ID and major, or advising membership).

**`select: false`.** Secrets are never returned by default:

```js
codeHash: { type: String, required: true, select: false }       // OtpToken
User.findOne({ email }).select('+passwordHash +tokenVersion')     // login asks for them explicitly
```

**Indexes**

- **Speed:** e.g. `{ term, major, semester, studyGroup }` on sections, used by templates.
- **Uniqueness:** one offering per course per term; one tutorial number per cohort per course.
- **TTL (time-to-live):** `{ expiresAt: 1 }, { expireAfterSeconds: 0 }` on `OtpToken`. MongoDB deletes expired reset codes by itself.

### Transactions and race conditions

Some actions change several documents that must all succeed or all fail. Assigning a student to a template, for example, releases old seats, takes new seats, replaces the schedule, and writes the activity log. We use:

```js
await mongoose.connection.transaction(async (session) => {
  // every write passes { session }; if anything throws, everything is rolled back
});
```

**Seats can never be overbooked.** Two students taking the last seat at the same moment is a **race condition**. We take a seat with a **conditional atomic update** (`services/seatService.js`):

```js
Section.updateOne(
  { _id: id, $expr: { $lte: [{ $add: ['$assignedCount', delta] }, '$capacity'] } },
  { $inc: { assignedCount: delta } },
);
```

The capacity check and the increment happen in **one** database operation, so only one of the two requests can succeed.

**Q: What's the difference between SQL and MongoDB?**

- **SQL:** tables with fixed columns, joins, a schema enforced by the database.
- **MongoDB:** flexible documents. Nested data (e.g. a slot's meetings array) lives inside the document. Relationships use references plus `populate`.
- We get a fixed schema anyway through Mongoose.

---

## 6. Authentication: JWT, Cookies and bcrypt

### Password storage: bcrypt

Passwords are **never stored**. We store a **bcrypt hash**:

```js
passwordHash = await bcrypt.hash(password, 10);    // 10 = salt rounds (cost factor)
const ok = await bcrypt.compare(input, user.passwordHash);
```

- **Hashing is one-way.** You can't get the password back from the hash.
- **bcrypt adds a random salt**, so two users with the same password get different hashes.
- **It is deliberately slow**, which makes brute-force guessing expensive.

### JWT (JSON Web Token)

A JWT is a signed token with three parts, `header.payload.signature`:

- **Header:** the signing algorithm.
- **Payload:** data (claims). Ours is `{ id, role, kind, tokenVersion }` plus an expiry (`exp`).
- **Signature:** an HMAC of the header and payload, made with our secret `JWT_SECRET`.

The payload is **only Base64-encoded, not encrypted**: anyone can read it, so never put secrets in it. Nobody can *change* it without the secret, though, because the signature would no longer match. `jwt.verify` checks the signature and the expiry.

### Our login flow (`backend/src/utils/tokens.js`, `controllers/authController.js`)

1. `POST /api/auth/login` with `{ email, password }`.
2. The backend loads the user with `+passwordHash +tokenVersion` and checks:
   - the password, with `bcrypt.compare`;
   - that the account is active (Req 10).
3. It signs a JWT that is valid for 1 day:
   ```js
   jwt.sign({ id, role, kind, tokenVersion }, process.env.JWT_SECRET, { expiresIn: 86400 });
   ```
4. It sends the JWT in an **httpOnly cookie**:
   ```js
   res.cookie('token', token, { httpOnly: true, sameSite: 'lax', secure: inProduction, maxAge: 1 day });
   ```
5. From then on, the browser automatically sends the cookie with every request (because of Axios `withCredentials`).

### Why a cookie and not localStorage?

- **httpOnly** cookies can't be read by page JavaScript, which protects the token from **XSS**: injected scripts can't steal it.
- **`sameSite: 'lax'`** helps against **CSRF**: other sites can't make the browser send our cookie on POST requests.
- **`secure`** sends the cookie over HTTPS only, once deployed.

### Checking every request: `requireAuth`

`requireAuth`, in `backend/src/middleware/auth.js`, runs on every protected request:

1. It reads `req.cookies.token`. If there is none, it returns 401.
2. It runs `jwt.verify`. If the token is tampered with or expired, it returns 401.
3. **It reloads the user from the database.** If the account was deactivated, or `tokenVersion` changed, it returns 401. This is why deactivation (Req 10) and password reset (Req 2) take effect **immediately**, even for someone who is already logged in.
4. It sets `req.user` for the next middleware and the controller.

`requireRole(...roles)` then returns **403** if `req.user.role` isn't allowed.

### Restoring the session after a refresh

React loses its memory when the page reloads. To restore the session, `AuthProvider` calls `GET /api/auth/me` on startup. The cookie is sent automatically, so the backend replies with the user, or with 401 if nobody is logged in.

### Logout

`POST /api/auth/logout` clears the cookie on the server (`res.clearCookie`).

### Authorization is enforced on the backend

Hiding a button in React is **not** security: anyone can call the API with Postman. Every protected route uses `requireAuth` plus `requireRole`. "Own data only" rules are checked in the controller or service. For example, a student can read only their own transcript, and an advisor sees only advising students.

**Q: What happens if someone edits their JWT to say `role: administrator`?** The signature no longer matches, so `jwt.verify` throws and they get a 401. On top of that, we always reload the user from the database and use the role stored there.

---

## 7. Password Reset with OTP, and Nodemailer

### The OTP flow (Req 2)

1. **Request a code:** `POST /auth/forgot-password { email }`
   - The backend generates a 6-digit code with `crypto.randomInt` (cryptographically secure).
   - It stores only a **bcrypt hash** of the code in `OtpToken`, with `expiresAt` (TTL from the `Setting` collection) and an attempts counter.
   - It emails the code.
   - **It gives the same answer whether or not the email exists.** That stops attackers from discovering which emails are registered (user enumeration). There is also a 60-second resend cooldown (429 Too Many Requests).
2. **Verify the code:** `POST /auth/verify-otp { email, code }`
   - The backend compares the code with the hash.
   - Wrong codes count attempts ("4 attempts left"); after the maximum, the code is dead.
   - A correct code returns a **short-lived reset JWT** (`purpose: 'password_reset'`).
3. **Set the new password:** `POST /auth/reset-password { resetToken, password, confirmPassword }`
   - The backend checks password strength, then the reset token, then marks the code as used. A code can't be used twice.
   - It saves the new bcrypt hash **and increments `tokenVersion`**. Every old session cookie on every device stops working, because `requireAuth` compares `tokenVersion`.

### Nodemailer (`backend/src/services/emailService.js`)

Nodemailer is the Node library for sending email over **SMTP**. We send through a Gmail account using an **App Password** (a 16-character password Google generates for apps). It is never the real Gmail password.

```js
transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: SMTP_USER, pass: SMTP_PASS } });
await transporter.sendMail({ from: '"USMS" <…>', to, subject, text, html });
```

- If `SMTP_USER` / `SMTP_PASS` are missing, the email is **printed in the backend terminal instead**, so development never blocks.
- If sending fails, the issued code is cancelled and the user gets **503** "We could not send the email right now".
- **Uses:** OTP codes (Req 2), and notifying an advisor when they are added to or removed from the advising system (Req 13).

**Lesson learned (good to mention).** Our seeded staff emails are fake `@guc.edu.eg` addresses. Sending test emails to them caused bounces, and GUC's mail gateway (Cisco IronPort) temporarily blocked our sender for "too many invalid recipients". We now test only with real addresses.

### dotenv and secrets

`backend/.env` holds `MONGO_URI`, `JWT_SECRET`, `SMTP_USER`, `SMTP_PASS` and `CLIENT_URL`. The **dotenv** package loads them into `process.env`. `.env` is in `.gitignore` and never committed; `.env.example` is the template.

---

## 8. React: The Fundamentals

### What React is

React is a library for building UIs out of **components**. You describe **what** the UI should look like for the current data (it is **declarative**), and React updates the real page (the DOM) when the data changes.

### Components and JSX

A component is a function that returns **JSX**: HTML-like syntax inside JavaScript.

```jsx
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}
```

- **Props** are the inputs a component receives from its parent (`roles`, `children`). They are read-only.
- **State** is data the component owns that changes over time. Changing state re-renders the component.
- **`children`** is whatever is placed between the component's tags, e.g. `<ProtectedRoute><AdminPage/></ProtectedRoute>`.

**Rendering lists:** `offerings.map((o) => <Row key={o._id} … />)`. The `key` helps React track which item is which between renders.

**Conditional rendering:** `{loading ? <Spinner/> : <Table/>}` or `{error && <Alert/>}`.

### Vite

Vite is the development server and build tool:

- It serves the app on `localhost:5173`.
- It has very fast **hot reload**: edits appear without a full refresh.
- `npm run build` bundles everything into optimized static files for deployment.

It replaced the older Create React App.

### React 19

We use React 19. The features we use are standard: function components and hooks. Class components are not used anywhere.

---

## 9. Hooks: What They Are and How We Used Them

Hooks are functions starting with `use` that let function components have state, side effects and context.

**Rules of hooks:**

- Call hooks only at the top level of a component or custom hook: never inside `if`, loops or nested functions.
- Call them only from React functions.

ESLint's `eslint-plugin-react-hooks` checks these rules for us.

Usage counts in our frontend (approximate): `useState` 267, `useEffect` 59, `useCallback` 18, `useMemo` 15, `useNavigate` 16, `useLocation` 12, `useRef` 7, `useParams` 7, `useId` 7, `useSearchParams` 5, plus our own custom hooks.

### useState: local state

```js
const [capacity, setCapacity] = useState('');   // form field
const [loading, setLoading] = useState(true);   // loading flag
```

Calling `setX` schedules a re-render with the new value. State updates are **asynchronous**, and you never mutate state directly: you always create a new value.

### useEffect: side effects (loading data, timers, subscriptions)

The effect runs after rendering, and again whenever a value in the **dependency array** changes. The function it returns is the **cleanup**.

```js
// AuthProvider: on page load, ask the backend who is logged in
useEffect(() => {
  let ignore = false;
  authApi.me()
    .then((u) => { if (!ignore) setUser(u); })
    .catch(() => { if (!ignore) setUser(null); })
    .finally(() => { if (!ignore) setLoading(false); });
  return () => { ignore = true; };   // cleanup: ignore late answers after unmount
}, []);                              // [] = run once, when the component mounts
```

The `ignore` / `cancelled` flag avoids setting state on a component that is gone, and avoids an **out-of-order response** overwriting newer data.

**Debounced search** (`hooks/useCourseOfferings.js`):

```js
useEffect(() => {
  const timer = setTimeout(() => setParam({ q: searchText.trim() }), 300); // wait for typing to pause
  return () => clearTimeout(timer);                                         // cancel on the next keystroke
}, [searchText]);
```

### useContext and Context: global state without "prop drilling"

The logged-in user is needed everywhere: the sidebar, route guards, pages. Instead of passing it through every component, we create a **Context**:

- `context/authContext.js` creates the context.
- `context/AuthProvider.jsx` wraps the whole app and holds `user`, `loading`, `login`, `logout`.
- `context/useAuth.js` is a custom hook around `useContext(AuthContext)`. It throws a clear error if used outside the provider.

```js
const { user, login, logout } = useAuth();
```

### useMemo and useCallback: avoid needless recalculation and re-renders

- **`useMemo(() => value, deps)`** remembers a computed value until its dependencies change, e.g. the context value object, or a filtered list.
- **`useCallback(fn, deps)`** remembers a function, so children and effects that depend on it don't re-run every render (`login`, `logout`, `setParam`).

In `AuthProvider`, the context value is wrapped in `useMemo`. Otherwise every render would create a new object, and *every* consumer would re-render.

### useRef

`useRef` holds a value that survives re-renders **without** causing one, or a reference to a DOM element. We use it in three places:

- `OtpInput.jsx` keeps refs to the 6 code boxes, so typing a digit moves the focus to the next box.
- `ui/Dialog.jsx` keeps a ref to the dialog panel, for focus handling.
- The schedule page passes a ref to `PrintButton`, so `react-to-print` knows which part of the page to print.

### useId

`useId` generates unique, stable ids to connect `<label htmlFor>` to inputs. This matters for accessibility, and when a component appears twice on a page.

### React Router hooks (react-router-dom v7)

| Hook | Use in USMS |
|---|---|
| `useNavigate()` | Go to another page from code, e.g. after creating an offering, to its detail page |
| `useParams()` | Read URL parameters, e.g. `/admin/offerings/:id` → `id` |
| `useLocation()` | Read the current URL or state, e.g. the "Please log in" message passed to `/login` |
| `useSearchParams()` | **Filters live in the URL** (`?term=…&status=…&q=…`). Reloading, or pressing "Back to course offerings", restores the same view |
| `useOutletContext()` | Pass data from a parent layout route to its nested pages (the student detail tabs) |

### Custom hooks: our own reusable logic

A custom hook is a function that starts with `use` and calls other hooks. It moves data loading and state out of the page, so pages stay focused on the UI. Ours are in `frontend/src/hooks/`:

| Hook | What it manages |
|---|---|
| `useCourseOfferings` | Terms, filters in the URL, debounced search, the loading/error/data state of the offerings list |
| `useOfferingDetails` | One offering plus its slots; reload after edits |
| `useCourseCatalogue`, `useCourseDetails`, `useCourseForm` | Course catalogue list, course details, course form state and validation |
| `useAcademicTerms` | Terms list plus create and edit |
| `useScheduleTemplates`, `useTemplateDetails` | Schedule templates (study groups) |
| `useStudentList` | Student directory: search, filters, results |
| `useInstructorAccounts` | Doctors and TAs for instructor pickers |
| `useForgotPassword` | The 3-step OTP reset flow (email → code → new password) |

The typical pattern inside each hook:

- **state:** `{ data, loading, error }`;
- **an effect** that calls the API module;
- **cancellation** on unmount;
- **a `reload()` function** returned to the page.

---

## 10. Routing and Page Structure

`frontend/src/App.jsx` defines every route with React Router's **nested routes**:

```jsx
<Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>           // logged-in area + sidebar
  <Route path="/admin" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR]}><Outlet /></ProtectedRoute>}>
    <Route path="offerings" element={<CourseOfferingsPage />} />
    <Route path="offerings/:id" element={<CourseOfferingDetailPage />} />
    <Route path="*" element={<Navigate to="/admin/courses" replace />} />
  </Route>
</Route>
```

- **`<Outlet />`** is where a parent route renders its matching child page. That's how one layout (sidebar plus header) wraps every page.
- **`ProtectedRoute`**: not logged in → `/login`; wrong role → the user's own home.
- **`StudentTypeRoute`**: some student pages exist only for one student type. Swaps are for normal students only; the wallet and preferences are for advising students only.
- **`GuestRoute`**: a logged-in user who opens `/login` is sent home.
- **After login,** users are redirected by role: student → `/student`, advisor → `/advisor`, coordinator → `/coordinator`, admin → `/admin`.

**Q: Is hiding routes enough for security?** No. Route guards are for user experience only. The backend still checks every request (section 6).

---

## 11. UI: Tailwind CSS, Components and UX States

### Tailwind CSS

Tailwind is a **utility-first** CSS framework. You style with small classes directly in JSX instead of writing CSS files:

```jsx
<button className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
```

- **Fast and consistent.** Everyone uses the same spacing and color scale; indigo is our primary color.
- **Responsive prefixes:** `sm:grid-cols-2` applies from small screens up. The layout works on phones.
- **Small bundle:** unused classes are removed at build time.
- **PostCSS + Autoprefixer** add browser prefixes automatically.

### Icons

The icons come from `lucide-react` (`<CalendarDays />`, `<BookOpen />`, …).

### Shared components (graded for consistency)

| Component | Use |
|---|---|
| `Modal`, `ConfirmDialog` | Every form dialog, and every "are you sure?" before deleting |
| `ScheduleGrid` / `WeeklySchedule` | The weekly timetable, reused by students, staff, templates and swap comparison |
| `PageShell`, `layout/AppLayout`, `SideBar` | Same page frame, header and navigation everywhere |
| `SearchBar`, shared tables | Same search and list look on all list pages |
| `FullPageLoader` | Loading state |

### Every page handles four states (graded)

1. **Loading:** a spinner or loader while the data arrives.
2. **Error:** the backend's `{ message }` in an alert, often with "Try again".
3. **Empty:** "No offerings match these filters", "No schedule yet".
4. **An in-app way back:** "Back to course offerings", "Back to dashboard". Users never rely on the browser's back button.

### Client-side vs server-side validation

Forms validate in the browser for quick feedback; for example, a meeting must be between 08:15 and 17:15. **The backend validates again**, because the frontend can be bypassed. The term date rules, for example, exist on both sides: `backend/src/utils/termRules.js` and the matching `frontend/src/components/terms/termRules.js`.

---

## 12. Other Libraries in the Stack

| Library | Side | What it does in USMS |
|---|---|---|
| `cookie-parser` | Backend | Reads the `Cookie` header into `req.cookies` (needed for the JWT cookie) |
| `cors` | Backend | Allows the React origin (5173) to call the API (5000) with credentials |
| `bcryptjs` | Backend | Hashes passwords and OTP codes |
| `jsonwebtoken` | Backend | Signs and verifies session and reset JWTs |
| `nodemailer` | Backend | Sends OTP and notification emails over Gmail SMTP |
| `dotenv` | Backend | Loads `.env` secrets into `process.env` |
| `csv-parse` | Backend | Parses uploaded CSV files for the course import (Req 128). The route accepts `text/csv` with `express.text({ type: 'text/csv', limit: '1mb' })`; every row is validated, and **nothing is saved unless the whole file is valid**, inside a transaction |
| `nodemon` | Backend (dev) | Restarts the server automatically when a file changes (`npm run dev`) |
| `react-router-dom` | Frontend | Pages and URLs, route guards, URL filters |
| `axios` | Frontend | HTTP client (section 3) |
| `react-to-print` | Frontend | Prints the processed schedule (Req 49). `useReactToPrint` with a ref to the schedule |
| `lucide-react` | Frontend | Icons |
| Tailwind, PostCSS, Autoprefixer | Frontend | Styling |
| ESLint | Both | Catches bugs and enforces style, including the hook rules |
| `node --test` | Both | Node's built-in test runner. Our unit and integration tests, e.g. `courseOfferingRules.test.js`, `transcriptYears.test.js` |

**PDF transcripts (Req 56).** The transcript PDF is built **in the browser** (`frontend/src/utils/academicHistoryPdf.js`) from the history data that the API already allowed the user to see. It follows the selected academic year or the entire transcript. Because it is built in the browser, no extra PDF endpoint is needed.

---

## 13. Project Conventions and Rules (be ready to justify them)

1. **No hand-typed status strings.** Every enum lives in `backend/src/constants/index.js` (`E.ROLES.ADVISOR`, `E.SCHEDULE_STATES.DRAFT`). This prevents typos and gives one place to change a value.
2. **Workflow status is derived, never set by a user** (Req 6). The `WorkflowService` computes each student's status from what has happened: schedule state, swaps, requests.
   | Student type | Statuses |
   |---|---|
   | Normal | Schedule Assigned → Swap Request Open → Completed / Withdrawn / Expired |
   | Advising | Not Started → Draft / Reopened → Ready for Student Review → Processed; Change Request Pending while a slot change is open |
3. **Schedule state vs workflow status.**
   - A **schedule state** (`draft` / `ready_for_review` / `processed`) controls which actions are allowed.
   - A **workflow status** is the label staff see and filter by.
   - A student never sees a **draft** schedule.
4. **Never hard-delete users.** They are deactivated (`accountStatus`) or removed from the advising system. History keeps a snapshot of each person.
5. **Seats, swaps and money use transactions,** plus conditional `$inc` for seats (section 5).
6. **Schema changes are additive.** New fields are optional or have a default, so teammates' data and code keep working.
7. **Errors are always `{ message }` with a meaningful status,** and 500 never leaks internals.
8. **Secrets never go into git.**
9. **Git workflow.**
   - One branch per feature, with pull requests into `main`; `main` must always run.
   - To resolve conflicts, merge `main` into your branch. Never force-push or rebase shared branches.
   - Each member needs at least 3 meaningful commits per sprint.

### The domain model in one breath

- **Course and offering.** A **Course** is in the catalogue. An **AcademicTerm** has dates and deadlines. A **CourseOffering** is one course in one term: instructors, eligible major/semester groups, draft or published.
- **Section.** A Section (a "slot") is a lecture, tutorial or lab group. It has meetings (day, time, room), a capacity and an assigned count; the remaining capacity is calculated.
- **ScheduleGroup.** A ScheduleGroup is a standard template: one study group of a cohort, e.g. CS 5 Group 2. A normal student keeps the **same tutorial number** in every course.
- **Schedule.** A Schedule is a student's timetable for a term: `standard` (from a template) or `advising` (built by an advisor).
- **Transcript.** `CourseAttempt` and `TermStanding` form the transcript. GUC GPA is inverted (0.7 is best, 5.0 is worst; probation at 3.70 or above).

### Rules worth explaining with an example

- **Clash detection.** Two meetings clash if they're on the same day and `a.start < b.end && b.start < a.end`. Times are stored as minutes since midnight: 08:15 is 495. We check:
  - room double-booking;
  - instructor double-booking;
  - the timetables of students and templates that use a slot, before a slot is moved.
- **Teaching hours.** Classes must fit within 08:15–17:15, Saturday to Thursday. Friday isn't a teaching day.
- **Publishing (Req 27).** Only published offerings can be scheduled. Unpublishing is blocked while a processed or active schedule, or a published template, uses the offering.
- **Deletes (Req 26).** A slot or offering with assigned students, or used by a schedule or template, can't be deleted. The error lists the reasons.

---

## 14. Quick-fire Questions for Practice

| Question | Short answer |
|---|---|
| What is the virtual DOM? | React's in-memory copy of the UI. React compares (diffs) it with the previous version and updates only the changed parts of the real DOM |
| State vs props? | State is owned by the component and changes over time; props are passed in by the parent and are read-only |
| Why `key` in lists? | So React can match list items between renders and keep each item's state |
| What does `useEffect` with `[]` do? | Runs once, after the first render (on mount); its cleanup runs on unmount |
| Why the cleanup / `ignore` flag? | To avoid updating state after unmount, and to stop a slow, older response overwriting newer data |
| What is prop drilling, and how did we avoid it? | Passing props through many layers; we used Context (`AuthProvider` + `useAuth`) |
| What is middleware? | A function that runs before the handler and can modify, stop or pass on the request (`requireAuth`, `requireRole`, `express.json`) |
| Where is the JWT stored, and why? | In an httpOnly cookie: page scripts can't read it (XSS), and `sameSite: 'lax'` limits CSRF |
| How does deactivating a user log them out immediately? | `requireAuth` reloads the user on every request and rejects inactive accounts |
| How does a password reset log out other devices? | `tokenVersion` is incremented; old JWTs hold the old version and are rejected |
| Hashing vs encryption? | Hashing is one-way (passwords, OTP codes); encryption is reversible with a key |
| Why do we never store the OTP code in plain text? | If the database leaked, the codes would be usable; we store a bcrypt hash and compare |
| PUT vs PATCH? | PUT replaces the whole resource; PATCH changes only the fields that are sent |
| Why does Axios throw on 404 but fetch doesn't? | Axios treats any non-2xx status as an error; fetch only rejects on network failure |
| What is `withCredentials`? | It tells the browser to send cookies on cross-origin requests to our API |
| What does `populate` do? | It replaces a stored ObjectId reference with the referenced document (like a join) |
| What is a transaction? | Several writes that succeed or fail together (atomic); we use one when assigning students, changing seats and importing CSV files |
| How do you stop two students taking the last seat? | A conditional atomic update: only increment if `assignedCount + 1 <= capacity`, in one database operation |
| What is a TTL index? | MongoDB deletes the document automatically after a time; we use it for expired OTP codes |
| Why does Express 5 matter here? | Errors thrown in async handlers reach the error middleware without try/catch |
| Why are filters kept in the URL? | Reloading, sharing a link, or pressing "Back" restores the same filtered view (`useSearchParams`) |
| What is Vite? | The development server (hot reload) and production bundler for the React app |
| What is CORS? | A browser rule that blocks requests to another origin unless that server allows it |
| Why put business logic in services? | Controllers stay thin, and several controllers reuse the same rules (clash checks, seats, workflow) |
