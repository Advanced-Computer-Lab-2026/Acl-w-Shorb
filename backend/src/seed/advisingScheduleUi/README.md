# Advising schedule UI tests

These cases verify R79–R82 using the normal browser screens. Each fixture student has a separate schedule. The few deliberately inconsistent records make it possible to check validation for states the normal editing screens prevent.

## 1. Set up an isolated database

1. Stop the backend. Save your current development settings before editing `backend/.env`.
2. Change only the database name in `MONGO_URI` to `usms_advising_schedule_ui` or a name such as `usms_advising_schedule_ui_qa1`. Keep the host, credentials, replica-set parameters, and other connection options. If your database authenticates against a separate database, preserve `authSource` too. Use an empty database on a MongoDB replica set or Atlas that supports transactions.
3. Set the fixture environment. Keep your local JWT configuration. Leave SMTP credentials and Stripe keys empty for this run.

   ```dotenv
   NODE_ENV=development
   PORT=5000
   CLIENT_URL=http://localhost:5173
   NOTIFICATION_EMAIL_MODE=off
   NOTIFICATION_EMAIL_ALLOWLIST=
   DEV_DEADLINES_OPEN=
   SMTP_USER=
   SMTP_PASS=
   STRIPE_SECRET_KEY=
   ADVISING_SCHEDULE_UI_PASSWORD=Password123!
   ```

4. From `backend`, run these commands. Confirm the backend reports the same database name as the seed.

   ```powershell
   npm run seed:advising-schedule-ui -- --dry-run
   npm run seed:advising-schedule-ui
   npm run dev
   ```

5. In another terminal, start the frontend from `frontend`.

   ```powershell
   npm run dev
   ```

6. Open `http://localhost:5173`. If Vite uses a different port, set `CLIENT_URL` to that exact origin and restart the backend. Use separate browser profiles for simultaneous staff and student sessions. Tabs within a profile share authentication.

The seed prints the deadline. The advising window lasts seven days from seeding. The synthetic current term accommodates testing at any time of year. Leave its dates alone in **Academic Terms**.

## 2. Choose the fixture account

All logins use the configured fixture password. The script falls back to `SEED_PASSWORD`, then `Password123!`. Staff navigate to **Advising Students** as Advisor or **Student Management** as Coordinator or Administrator. Search using the student ID, open the result, and choose **View schedule**. The guide calls this the staff **Schedule** page.

| Staff login | Role |
| --- | --- |
| `asv.advisor@guc.edu.eg` | Active Advisor assigned to the advising fixture students |
| `asv.coordinator@guc.edu.eg` | Coordinator |
| `asv.admin@guc.edu.eg` | Administrator for offering edits and read-only checks |
| `asv.nonmember@guc.edu.eg` | Advisor outside the advising system |

Each student login is `asv.<account>@student.guc.edu.eg`. For example, the first student is `asv.advisor@student.guc.edu.eg`.

On the staff **Schedule** page, choose **Mark ready for student review → Mark ready**, **Process schedule → Process schedule**, or **Reopen schedule → Reopen schedule** after entering a reason. Use Coordinator or Administrator for **View schedule history**, including when an Advisor performed the action.

| Account | Student ID | Starting case |
| --- | --- | --- |
| `advisor` | `98-97001` | Valid Draft for the Advisor lifecycle |
| `coordinator` | `98-97002` | Valid Draft for the Coordinator lifecycle |
| `issues` | `98-97003` | Draft with eight validation issues |
| `incomplete` | `98-97004` | Draft missing a lecture |
| `empty` | `98-97005` | Empty Draft |
| `stale` | `98-97006` | Valid Draft with a full lecture and an offering to unpublish |
| `unavailable` | `98-97007` | Valid Draft with an unavailable retake outside the schedule |
| `staleprocess` | `98-97008` | Ready schedule with a stale passing result and a missing lab |
| `removal` | `98-97009` | Valid Draft with a mandatory retake eligible for a removal request |
| `wallet` | `98-97010` | 24-credit Draft and EGP 10,000 synthetic balance |
| `defer` | `98-97011` | 24-credit Draft for installment deferral |
| `failed` | `98-97012` | Ready schedule, approved extra hours, failed payment history, and EGP 10,000 synthetic balance |
| `cancelled` | `98-97013` | Ready schedule, approved extra hours, and cancelled payment history |
| `normal` | `98-97014` | Processed standard schedule |

## 3. Run and record the cases

1. Start with [Validation and Ready for Student Review](01-validation-and-ready.md).
2. Continue with [Processing and reopening](02-process-and-reopen.md). The two lifecycle accounts should still be Ready at the start of that guide. You can run the other accounts independently, except where a case explicitly asks you to leave another student’s request pending.
3. Record **Pass**, **Fail**, or **Blocked** for each case. For a failure, capture the actual message and state after refresh, along with the actor, student ID, case ID, and steps. For a blocked case, record the missing prerequisite. Capture the issue list or dialog, the student timetable or PDF where relevant, and the matching history entry for successful Process and Reopen actions. Keep test evidence outside the repo.

## 4. Replay or clean up

Running the seed again with no arguments preserves changes. Stop the backend before using either command below. Reset clears the fixture’s UI progress and opens a new seven-day test window. Cleanup removes fixture records while retaining the database.

```powershell
npm run seed:advising-schedule-ui -- --reset
npm run seed:advising-schedule-ui -- --cleanup
```

After cleanup, restore your original settings before restarting normal development.
