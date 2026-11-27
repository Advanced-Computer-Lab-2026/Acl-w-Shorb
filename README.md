# GUC Compass · University Schedule Management System

**CSEN 704 Advanced Computer Lab · Team Acl-w-Shorb · Sprint 2 project guide**

GUC Compass takes a course from the university catalogue to a seat on a student's timetable. Administrators publish course offerings, coordinators build study groups, advisors resolve individual scheduling problems, and students see the resulting schedule, decisions and charges in one portal.

[Features](#features) · [Screenshots](#screenshots) · [Installation](#installation) · [API reference](#api-reference) · [Tests](#tests)

## Motivation

A free seat alone does not make a course a valid choice. The student must meet its prerequisites, have enough credit hours, and fit its lecture, tutorial and lab into the rest of the week. An advising student may also need a coordinator's decision before the schedule can be processed. Compass keeps those decisions attached to the student, course and academic term so the next person in the workflow can see what still needs attention.

For example, a coordinator can approve four extra hours while the student still owes EGP 3,200. The student can then choose a settlement method. The request, payment history and schedule record different stages of that decision.

## Build status

| Check | Result for this report |
|---|---|
| Production frontend build | Passed with Node 24 and Vite 8 |
| Frontend lint and automated tests | ESLint passed. All 69 tests passed. |
| Backend term and settlement rules | All 22 tests in the two suites listed under Tests passed. |
| Local demo | Captured five screens from the running application using the seeded advising-student account. |
| Full backend integration suite | Outside this verification run. Database-backed suites require a configured test database. |

**Known limitations and setup issues**

- The frontend API client points to `http://localhost:5000/api`. Running the backend on a different port or deploying to another host also requires updating the [client configuration](frontend/src/api/axios.js) and the backend's allowed client origin.
- The demo uses dated terms. The server recalculates the current term against the clock. Once a term ends, its unpaid requests move to history and settlement closes. The development deadline override only extends supported deadlines to term end.
- Stripe Checkout runs in test mode. Google Calendar requires OAuth credentials and a permitted Google test account while the OAuth app is in testing. SMTP credentials control email delivery. These external integrations were not exercised for this report.
- The standard seed **replaces application data** in the selected database. Use a dedicated development database. Run the dry check before seeding.

## Code style

Both applications use JavaScript ES modules. React components and Mongoose models use PascalCase, such as `GraduationPlanPage` and `ExtraHoursRequest`. Functions and variables use camelCase, hooks begin with `use`, and shared enumerations use upper snake case. Status values stored in documents use lower snake case, such as `awaiting_payment_choice`. Test files sit beside the implementation and end in `.test.js`.

In the API, routes declare authentication and role requirements, controllers translate HTTP input and output, and services apply the scheduling and financial rules. Express error middleware maps failures to HTTP responses. On the client, page components compose the interface and API modules share an Axios instance that sends the session cookie. The frontend includes an [ESLint configuration](frontend/eslint.config.js).

## Screenshots

These screens follow one seeded advising student, Mohamed Baron, from sign-in through plan review and payment. They use demo academic and financial records.

**1. Sign in.** The same university sign-in leads each role to its own workspace.

![GUC Compass sign-in form with university email, password and password recovery](screenshots/01-sign-in.png)

**2. Graduation plan.** Expand a term to see its assigned courses. The separate exit-exam requirement links to the coordinator's decision.

![Accepted graduation plan with a term expanded to show courses and credit hours](screenshots/02-graduation-plan.png)

**3. Exit exam.** The student can read the advisor's request and the coordinator's response for Operating Systems.

![Exit-exam request history for CSEN 602 Operating Systems](screenshots/03-exit-exam.png)

**4. Extra hours.** A current approval appears under **Action needed** when the student can settle it. Previous decisions appear in history.

![Extra-hours requests grouped by student action, pending approval and history](screenshots/04-extra-hours.png)

**5. Academic history.** The transcript records course attempts, including repeats and makeups, so the student and advisor can follow how a result was reached.

![Student academic history with term and course records](screenshots/05-academic-history.png)

## Technologies and frameworks

| Part | Technology and purpose |
|---|---|
| Browser | React 19 renders the role-specific pages. React Router handles navigation, Axios calls the API, Tailwind CSS and page styles define the layout, and Lucide supplies icons. |
| Build | Vite serves the development client and bundles the production site. npm lockfiles pin each application's dependencies. |
| API | Node.js and Express 5 expose JSON endpoints. JWTs in HTTP-only cookies carry sessions, bcryptjs hashes passwords, and csv-parse reads course imports. |
| Data | MongoDB stores terms, offerings, sections, attempts, schedules and financial records. Mongoose defines schemas and indexes. Transactions coordinate operations such as payments and seat assignment. |
| Integrations | Nodemailer handles email, Google Calendar supports schedule sync, and Stripe Checkout handles sandbox card payments through its REST API. |
| Verification | Node's built-in test runner and strict assertions cover business rules, presentation helpers and HTTP workflows. |

## Features

| Who uses it | What they can do |
|---|---|
| All users | Sign in and out, recover a password with a one-time code, use a role-specific dashboard, and read notifications. |
| Administrator | Manage users, catalogue courses and prerequisites, import course CSVs, set academic terms and deadlines, and prepare offerings with instructors, rooms, meetings and capacities. Preview copies from earlier terms, resolve conflicts and publish offerings. |
| Coordinator | Manage advising membership and advisor assignments, build study-group templates, assign students and review schedules. Review swap, slot-change, mandatory-course removal, extra-hours, exit-exam and graduation-plan requests as applicable. Reopen processed advising schedules and inspect activity and financial records. |
| Advisor | Review assigned students' transcripts, standing and preferences. Build and validate advising schedules against prerequisites, mandatory courses, time clashes, available seats and credit limits. Handle slot changes, request mandatory removals or extra hours, propose exit exams and submit graduation plans. |
| Student | View schedules and registered courses, review academic history and transcripts, and sync an eligible schedule to Google Calendar. Normal students can request schedule swaps. Advising students submit scheduling preferences and slot-change requests and follow their advisor's decisions. |
| Advising student finances and graduation | Choose wallet payment, sandbox card payment or deferral for approved extra hours. Review attempts, receipts, installment confirmations and wallet activity. View the accepted graduation plan and track the exit-exam decision. |
| Records and oversight | Track schedule revisions and the responsible staff member, search and export financial records, and retain payment, reversal and refund history. |

## Code examples

Each snippet comes from the application. The linked file contains its callers' surrounding rules or supporting definitions.

**1. Detect a timetable clash.** A class ending when the next one starts is allowed. [Timetable helpers](backend/src/utils/timetable.js)

```js
export function meetingsOverlap(a, b) {
  return a.day === b.day && a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}
```

**2. Report every unmet password rule.** The caller receives a list of messages and can show all required corrections at once. [Password validation](backend/src/utils/password.js)

```js
export function passwordProblems(password) {
  if (typeof password !== 'string') return PASSWORD_RULES.map((r) => r.message);
  return PASSWORD_RULES.filter((r) => !r.test(password)).map((r) => r.message);
}
```

**3. Preserve the identity attached to a decision.** A snapshot keeps the recorded name readable after a later account change. [Person snapshots](backend/src/utils/personSnapshot.js)

```js
export default function personSnapshot(user) {
  if (!user) return undefined;
  return {
    user: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    ...(user.studentId ? { studentId: user.studentId } : {}),
  };
}
```

**4. Identify an unsettled approval.** The request must have an approved decision and an unresolved settlement. Revocation or cancellation closes it. The API also checks the term end date before allowing payment. [Settlement rules](backend/src/services/extraHoursSettlementRules.js)

```js
export function isUnresolvedSettlement(request) {
  return request?.decision?.status === E.DECISION_STATUS.APPROVED
    && UNRESOLVED_SETTLEMENT_STATUSES.includes(request?.settlement?.status)
    && !request?.revokedAt
    && !request?.cancellation?.cancelledAt;
}
```

**5. Convert EGP to piastres for Checkout.** The gateway expects integer minor units, so EGP 3,200 becomes 320,000. [Payment gateway](backend/src/services/paymentGatewayService.js)

```js
export const toMinorUnits = (amount) => Math.round(Number(amount) * 100);
```

## Installation

Use **Node.js 24 with npm**, Git, and a MongoDB deployment that supports transactions, such as Atlas or a local replica set. The frontend and backend have separate lockfiles and install independently.

**1. Clone the repository and install the backend.** The commands below use PowerShell.

```powershell
git clone https://github.com/Advanced-Computer-Lab-2026/Acl-w-Shorb.git
cd Acl-w-Shorb/backend
npm ci
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

**2. Configure `backend/.env`.** Set `JWT_SECRET` to the generated value and `MONGO_URI` to your own database URI with a database name such as `usms_demo`. For Atlas, grant the database user access and allow connections from your development machine. Keep the local defaults `PORT=5000` and `CLIENT_URL=http://localhost:5173`. The [environment template](backend/.env.example) documents SMTP, notification delivery, Google OAuth, the calendar encryption key and Stripe test credentials. Keep actual secrets in the untracked `.env` file.

**3. Prepare demo data and start the API.** The first command validates fixtures in memory. Run the second only in the disposable database you intend to replace.

```powershell
npm run seed:check
npm run seed
npm run dev
```

**4. Start the frontend** in a second terminal, from the repository root.

```powershell
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5173**. Visit **http://localhost:5000/api/health** to confirm that the API reports `db: "connected"`. To build and serve the production client locally, run `npm run build` and then `npm run preview` from `frontend/`. If you sign in from the preview origin, set `CLIENT_URL` to that origin and restart the backend.

**Try the advising workflow.** On a freshly seeded demo database, sign in as `mohamed.baron@student.guc.edu.eg` with the fixture password `Baron123@`. Open **Graduation Plan**, expand a term, and follow **View exit exam request**. Then open **Extra-hours Requests**. During the seeded Winter 2026/2027 term, CSEN 909 has four approved extra hours awaiting settlement. Opening the request lets you inspect the EGP 3,200 charge before choosing a payment method.

## API reference

The development base URL is `http://localhost:5000/api`. Send JSON bodies with `Content-Type: application/json`. In Postman, retain the cookie returned by login and use the same hostname for subsequent requests. A protected endpoint returns HTTP 401 for a missing or expired session. Role guards return HTTP 403 for an unauthorized role.

| Method and path relative to `/api` | Access | Request or result |
|---|---|---|
| `GET /health` | Public | Returns service status and the MongoDB connection state. |
| `POST /auth/login` | Public | Send `{"email":"…","password":"…"}`. Returns the signed-in user and sets the session cookie. |
| `GET /auth/me` | Signed in | Restores the current user's session in the browser. |
| `POST /auth/logout` | Session client | Ends the session and clears the login cookie. |
| `GET /graduation-plans/accepted` | Advising student | Returns `{"plan":null}` until a plan is accepted, then returns its terms, courses and decision. |
| `GET /exit-exam-requests/mine` | Advising student | Returns the student's requests, newest first, with course details and the coordinator's response when decided. |
| `GET /extra-hours-requests/mine` | Advising student | Returns approved requests and whether each can still be settled. |
| `POST /graduation-plans/:id/submit` | Advisor | Submits the advisor's validated draft for coordinator review. |
| `PATCH /graduation-plans/:id/decision` | Coordinator | Send a decision such as `{"decision":"approved","note":"All remaining courses are covered."}`. Acceptance makes the plan visible to the student. |

The [API router](backend/src/routes/index.js) indexes all route groups. The [graduation-plan router](backend/src/routes/graduationPlanRoutes.js) shows how the same collection URL gives advisors and coordinators different views.

## Tests

### Postman API tests

The [Sprint 2 Postman collection](postman/compass-sprint-2.postman_collection.json) ran eight requests against the local Express API. All eight assertions passed. The final two access checks expect different outcomes. Baron receives **403 Forbidden** when signed in and trying to read the coordinator’s exit-exam queue. After logout, the session endpoint returns **401 Unauthorized**.

![Postman run summary for the Sprint 2 collection showing eight passing assertions](screenshots/postman-run-summary.png)

![Postman All Requests report showing database health, login, session restore, graduation plan, exit exam, role restrictions, logout and the final session check](screenshots/postman-request-results.png)

To reproduce the run, start the seeded API, import the linked JSON file into Postman, and set the collection variable `demoPassword` locally to Baron's fixture password from [Installation](#installation). Select **Run collection** and keep the requests in their saved order so the login cookie carries through to the protected reads and is cleared on logout.

### Automated rule tests

Run the frontend suite in `frontend/` with `npm test` and lint with `npm run lint`. In `backend/`, the following two suites run without a database:

```sh
node --test src/utils/termRules.test.js src/services/extraHoursSettlementRules.test.js
```

| Test case | Expected outcome |
|---|---|
| A summer term lasts four weeks plus one day | The validator flags the teaching end date. |
| Consecutive terms leave a six-day gap | The next term is rejected. A seven-day gap passes. |
| Advising deadline falls before term start | The validator identifies the advising deadline as invalid. |
| An approved request has a failed payment attempt | Settlement remains unresolved and the student can retry during the term. |
| An approved request is revoked | The request no longer qualifies for settlement. |
| A student attempts to defer after payment | The settlement rules reject the deferral. |
| A student opens settlement after term end | The rules return the term-ended reason. |

The assertions and fixtures are in the [academic term tests](backend/src/utils/termRules.test.js) and [extra-hours settlement tests](backend/src/services/extraHoursSettlementRules.test.js). For the full backend suite, configure a dedicated test database and run `npm test` from `backend/`. Integration tests exercise HTTP routes and write fixture documents. The [graduation-plan integration test](backend/src/controllers/graduationPlanReview.integration.test.js) covers coordinator decisions and what students can see afterward.

## Contribute

Use a feature branch and describe the role, term and initial state needed to reproduce the change. For a scheduling fix, include the two conflicting meetings or the credit-hour calculation. For a payment fix, include the decision and settlement states. Add a regression case when existing tests miss the issue, run the relevant checks above, and include a screenshot for visible UI changes. Include environment-variable names and mock values when documenting setup. Keep credentials and database exports out of commits.

## Credits

Developed by **Acl-w-Shorb** for **GUC CSEN 704, Advanced Computer Lab**. The [technical evaluation guide](Evaluation.md) explains the team's implementation. The [portal design notes](OXFORD_PAGE_CONVENTIONS.md) credit the University of Oxford's payments and refunds page, Oxford brand guidance and USWDS components for specific design decisions.

Primary references for the tools and external services used here include the [React documentation](https://react.dev/), [Express documentation](https://expressjs.com/), [Mongoose guides](https://mongoosejs.com/docs/guide.html), [Stripe Checkout documentation](https://docs.stripe.com/payments/checkout), and [Google Calendar API documentation](https://developers.google.com/calendar/api). Icons come from [Lucide](https://lucide.dev/), with Inter and Source Serif 4 distributed through [Fontsource](https://fontsource.org/).

## License

The [backend package](backend/package.json) declares **ISC**. The repository has no top-level license covering the entire application. Third-party components retain their own licenses, including the MongoDB Node.js driver under the [Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0), Lucide React under ISC, and the bundled fonts under the SIL Open Font License. Stripe integration calls the hosted REST API directly. The project does not bundle a Stripe SDK.
