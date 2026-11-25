# Notification and email UI test workflow

This dedicated fixture covers every notification story without changing production behavior or your normal development data. It creates a synthetic current term with a deadline **36 hours from seeding**, notifies nobody itself, and leaves the real UI actions for you to perform. The backend's scheduled jobs generate the probation, deadline and pending-reversal alerts after startup.

Only the pagination account starts with sample notifications, explicitly labelled as fixture history. Pre-approved financial requests and already-paid charges are prerequisites, not evidence that their earlier approval/payment notifications worked. Generate those events using the separate cases below.

## 1. Configure a dedicated database and the one real mailbox

1. Stop the backend before seeding or resetting. Keep the frontend stopped for initial setup too.
2. Save your existing development configuration. In `backend/.env`, change **only the database-name part** of `MONGO_URI` to `usms_notification_ui`. Keep the host, credentials, authSource and other connection options. Do not run the general `npm run seed` in this database.
3. Configure the following. The real address must be unused in this dedicated database and end in `@student.guc.edu.eg`:

   ```dotenv
   NODE_ENV=development
   NOTIFICATION_EMAIL_MODE=allowlist
   NOTIFICATION_TEST_EMAIL=YOUR_REAL_ADDRESS@student.guc.edu.eg
   NOTIFICATION_EMAIL_ALLOWLIST=YOUR_REAL_ADDRESS@student.guc.edu.eg
   NOTIFICATION_TEST_PASSWORD=Password123!
   SMTP_USER=YOUR_CONFIGURED_GMAIL_SENDER
   SMTP_PASS=YOUR_GMAIL_APP_PASSWORD
   ```

   Use your actual sender credentials; do not commit them. Leave `DEV_DEADLINES_OPEN` empty so deadline tests use the stored fixture deadlines.
4. To test without any real delivery, leave `NOTIFICATION_TEST_EMAIL`, `NOTIFICATION_EMAIL_ALLOWLIST`, `SMTP_USER` and `SMTP_PASS` empty. Keep mode `allowlist`.

All staff addresses are fake and **must stay excluded from the allowlist**. With your single real student mailbox, actual probation delivery can be verified; staff reminder content/scheduling is verified using the inbox, a no-send preview and delivery status. Actual delivery to a staff mailbox cannot be proven without a real staff account. Password-reset and advisor-membership emails are outside these notification stories and are not restricted by this allowlist: do not use those flows with fake accounts while SMTP is configured.

The script refuses production and any database name other than `usms_notification_ui` or `usms_notification_ui_<letters-and-digits>`. The first run requires an empty database. It never drops a database. Its synthetic term deliberately bypasses the normal season/calendar validation **only during native insertion into this dedicated fixture database**, allowing 48-hour reminder tests throughout the year. Do not copy this term into a real database or try to edit it through Academic Terms.

## 2. Prepare and start

From `backend`:

```powershell
npm run seed:notifications-ui -- --dry-run
npm run seed:notifications-ui
npm run dev
```

In a separate terminal, from `frontend`:

```powershell
npm run dev
```

Open the frontend URL printed by Vite (normally `http://localhost:5173`). The frontend and backend must use these test configurations. MongoDB must support transactions (Atlas or a replica set).

The password for all fixture accounts is `NOTIFICATION_TEST_PASSWORD`, falling back to `SEED_PASSWORD`, then `Password123!`. Seeding prints the exact account list and student IDs. Login is by email.

| Login | Role / purpose |
| --- | --- |
| `notify.admin@guc.edu.eg` | Administrator; financial records |
| `notify.coordinator@guc.edu.eg` | Coordinator; decisions and assignments |
| `notify.advisor@guc.edu.eg` | Active advisor, initially owns the advising students |
| `notify.idle-advisor@guc.edu.eg` | Active advisor with no assigned students initially |
| `notify.review@student.guc.edu.eg` | Ready/slot-change/process/reopen workflow |
| `notify.normal-a@student.guc.edu.eg`, `notify.normal-b@student.guc.edu.eg` | Processed schedules in compatible groups 1 and 2 |
| `notify.normal-assign@student.guc.edu.eg` | Normal student initially without a schedule |
| `notify.finance-approve@student.guc.edu.eg`, `notify.finance-reject@student.guc.edu.eg` | Extra-hours submission and decisions |
| `notify.wallet@student.guc.edu.eg` | Approved request; 10,000 EGP synthetic opening wallet balance |
| `notify.gateway@student.guc.edu.eg` | Approved pay-now request for failure/cancellation/retry |
| `notify.defer@student.guc.edu.eg` | Approved request awaiting installment choice |
| `notify.refund@student.guc.edu.eg` | Paid 2,400 EGP charge `NTF-REFUND`; pending slot-change request on the extra-hours course |
| `notify.reverse-defer@student.guc.edu.eg` | Outstanding charge `NTF-REVERSE-DEFER` |
| `notify.pending-reversal@student.guc.edu.eg` | Cancelled request whose charge `NTF-PENDING-REVERSAL` still needs reversal |
| `notify.plan@student.guc.edu.eg` | Complete draft graduation plan, ready to submit |
| `notify.exit-approve@student.guc.edu.eg`, `notify.exit-reject@student.guc.edu.eg` | Exactly one remaining failed course, `NTF 907` |
| `notify.removal@student.guc.edu.eg` | Failed regular attempt in mandatory course `NTF 905`; first-makeup removal case |
| Your `NOTIFICATION_TEST_EMAIL` | Advising probation student with two consecutive completed regular probation semesters |
| `notify.probation-one@student.guc.edu.eg` | One probation semester; no warning |
| `notify.probation-broken@student.guc.edu.eg` | Good standing followed by probation; no warning |
| `notify.probation-normal@student.guc.edu.eg` | Normal student with two probation records; no advising warning |
| `notify.inbox@student.guc.edu.eg` | 25 labelled pagination samples, 5 unread |

Without a real test address the probation account is `notify.probation@student.guc.edu.eg`.

Use separate browser profiles for simultaneous roles, or log out before switching. Ordinary tabs share authentication; multiple private windows may also share one private session. After each action, switch to its recipient and open **Notifications → Refresh**. Student notifications are at `/student/notifications`; staff use `/notifications`. The sidebar badge and sound use roughly 60-second polling.

## 3. Scheduled deadline and probation emails — test before assignments

1. Start/restart the backend after seeding. Its first background tick runs on startup; allow time for SMTP. Later ticks run every minute; probation eligibility is scanned hourly.
2. As `notify.advisor@guc.edu.eg`, open Notifications. Expect **one grouped advising-deadline reminder** with the count of assigned open schedules and the exact Cairo deadline. Follow **Review open schedules** to the advising student list filtered to this advisor. The reminder has no **Action required** badge.
3. As `notify.coordinator@guc.edu.eg`, expect one grouped deadline reminder with the same count in this fixture. Its link opens the advising student list. Test the pending financial-reversal alert in section 9.
4. As `notify.idle-advisor@guc.edu.eg`, expect **no deadline reminder**: no schedules are assigned to this advisor yet. Check this before step 4 below changes assignments.
5. As the real probation student, open **Academic History** and verify the two historical Winter/Spring probation entries. Open Notifications: expect **Academic probation warning**, explaining the risk in the following semester. Check that same GUC mailbox (including spam) for the email.
6. Log in as each of `probation-one`, `probation-broken` and `probation-normal`: no probation-warning notification should exist.
7. In another terminal, from `backend`, run these read-only commands:

   ```powershell
   npm run seed:notifications-ui -- --status
   npm run seed:notifications-ui -- --preview-emails
   ```

   Staff reminders should show `emailRequested=false`, `emailStatus=skipped`. Their previews show the recipient, subject and text **without sending**. The real probation notification should become `sent` after successful SMTP delivery. Missing SMTP produces development console output and leaves delivery pending; console output is not proof of an email being sent.
8. Restart the backend without resetting fixtures. Neither warning nor deadline reminder should duplicate. There is no additional 24-hour reminder. Only probation warnings and deadline reminders request notification email; ordinary workflow events below are in-app only.

## 4. Advisor assignment

1. Coordinator → **Student Management** → search `Notify review` → open the student.
2. Use **Assign advisor** to assign `notify.idle-advisor@guc.edu.eg`.
3. Log in as the idle advisor → Notifications: expect **An advising student was assigned to you**. Its link opens that student's record.
4. Coordinator → reassign that same student to `notify.advisor@guc.edu.eg`.
5. Main advisor → Notifications: expect a fresh assignment notice. Continue the remaining tests as this main advisor. Re-selecting an already-assigned advisor should be rejected without another notice.

## 5. Normal-student schedule processing and group swap

1. Coordinator → **Schedule Templates** → open **Notify group 1**, tutorial 1 → assign student **Notify normal-assign** (ID `98-96019`).
2. Normal-assign → Notifications: expect **Your schedule has been processed**; link opens My Schedule.
3. Normal-a → **Schedule Swap** → create a request targeting **group 2 / tutorial 2**. Expect **Your swap request is open** in normal-a's inbox. Follow its link and confirm that **My requests** is selected and shows your open request. Normal-b should see the eligible request in the swap queue and receive no notification for its opening.
4. Normal-b → Swap Requests → find the compatible group 1 request and complete it.
5. Both normal-a and normal-b receive **Your schedule swap is complete**. Their schedules exchange groups; the notification must not reveal the other student's identity.
6. Normal-assign and advising students receive no swap-completion notices for these two students.

## 6. Advising review, slot decisions, withdrawal, processing and reopening

1. Advisor → **Advising Students** → **Notify review** → **Schedule**.
2. Its draft already contains `NTF 902` with valid lecture/tutorial slots. Mark it **Ready for Student Review**.
3. Review student → Notifications: expect **Your schedule is ready for review** with **Action required**. Follow its link and confirm the schedule is visible.
4. Review student → **My Schedule** → **Request a slot change** → select the `NTF 902` tutorial. Enter a note such as “Please move me to tutorial 2”. Use **My Schedule** to start subsequent requests too.
5. Main advisor → Notifications: expect **Slot-change request needs review** with **Action required**. The idle advisor should not receive this submission because the student was reassigned back.
6. Follow the request link, compare alternatives, choose **tutorial 2**, approve, and enter a recognizable response note.
7. Review student → Notifications: expect an approval with the replacement slot and response note. Follow **View slot-change history** and confirm that **History** is open and shows the outcome. The advisor's submission notice loses **Action required** after refreshing.
8. Review student → request a **lecture** change, then withdraw that pending request. Main advisor gets separate submission and withdrawal notices. The withdrawal link opens the withdrawn request record and carries no action badge. Refresh and check that the submission has lost its action badge and the student received no decision notice for the withdrawal.
9. Review student → request another **tutorial** change. Coordinator → **Requests** → **Slot-change Requests** → reject it with a recognizable note. Review student gets the rejection and note. Its link opens **History**.
10. Advisor → review student's schedule → **Process**. All pending changes are now resolved. Student gets **Your schedule has been processed**, linking to My Schedule. Verify **Request a slot change** is absent there and the first review notice loses **Action required**.
11. Advisor → **Reopen**, enter “Notification reopen test”. Student gets a reopening notification with that reason and no destination link. While the schedule is a hidden draft, the earlier processing and review notices also have no schedule link. Keep the first review notice in your inbox for section 13.

## 7. Extra-hours submissions and decisions

The two finance students each have a 24-credit baseline (`NTF 903`), good standing and no pending reservations. `NTF 904` adds 3 credits, producing a valid 27-credit total under the default semester-8 allowance. Use **exactly this extra course**, not arbitrary courses from the list.

1. Advisor → **Extra-hours Requests** → new request → select **Notify finance-approve**, course **NTF 904**, 3 hours → preview → submit.
2. Coordinator → Notifications: expect **Extra-hours request needs review**. Follow it and approve with a note.
3. Finance-approve student → Notifications: expect approval and that note. The coordinator's submission notice stops requiring action.
4. Repeat with **Notify finance-reject**, but reject as coordinator. That student receives the rejection; finance-approve receives no notice for the other student's request.

## 8. Payments, failure/retry and deferred-charge creation

These accounts have separate pre-approved requests so one payment choice cannot block the other tests.

### Wallet success

1. Wallet student → **Extra-hours Requests** (`/extra-hours`) → open the approved `NTF 904` request.
2. Choose **Pay now**, then **Pay from wallet** and confirm. Cost is 2,400 EGP and the opening balance is 10,000 EGP.
3. Notifications: expect **Extra-hours payment received**, with the amount and reference. Its link opens the extra-hours request. Check that this event appears only in-app.

### Stripe failure, cancellation and retry

The fixture commands run the application's checkout and confirmation handlers with simulated Stripe responses. They create real financial records and trigger normal notifications in the fixture database. They require no Stripe key or external checkout.

```powershell
# From backend, while the UI/backend are using the fixture database:
npm run seed:notifications-ui -- --simulate-gateway=failed
```

1. Gateway student → Notifications: expect **Extra-hours payment declined** with the decline reason. Follow the link to the extra-hours request and verify the failed attempt in **Transaction History**.
2. Run `npm run seed:notifications-ui -- --simulate-gateway=cancelled`. Refresh and check for **Extra-hours payment cancelled** and a separate attempt in history.
3. Run `npm run seed:notifications-ui -- --simulate-gateway=succeeded`. Alternatively, if Stripe test mode is configured and you want to exercise hosted checkout, open the request, choose **Retry by card**, and complete a test payment. Expect one success notice with the reference. Confirm all three attempts remain in **Transaction History**.

### Add to installment

1. Defer student → **Extra-hours Requests** → approved request → choose **Add to next installment**.
2. Click **Confirm and add to installment**, then **Confirm**.
3. Notifications: expect **Extra hours added to your next installment**, with the amount, reference, and link to the extra-hours request.

## 9. Refunds, deferred-charge cancellation and coordinator action

1. Coordinator → Notifications: find **Financial reversal needs review** for `NTF-PENDING-REVERSAL`. It should appear once, even across repeated job ticks, and show **Action required**.
2. Follow the Financial Record link and cancel the deferred charge, entering a reason.
3. Pending-reversal student → Notifications: expect **Your deferred charge was cancelled**, with reference, amount and reason. Coordinator's original alert stops showing Action required after refreshing. It remains as history.
4. Coordinator or administrator → **Financial Records** → search `NTF-REFUND` → perform the wallet refund with a reason.
5. Refund student → Notifications: expect **Your refund was issued**, 2,400 EGP, wallet destination and reason. Also expect a **slot-change rejection** explaining that the extra-hours course was revoked; a pending request on that course was prepared for this case.
6. Check the refund student's Transaction History and wallet: one refund, not two. Repeating the same reversal is refused or unavailable, with no duplicate notification.
7. Coordinator/admin → Financial Records → search `NTF-REVERSE-DEFER` → cancel that deferred charge with a reason. Reverse-defer student gets the cancellation notice; no wallet credit should occur.

## 10. Mandatory-course removal

1. Advisor → **Notify removal** → Schedule / mandatory-course controls. `NTF 905` is a failed regular attempt and is present as a mandatory course.
2. Request its removal with reason **First makeup eligible** and explanatory details.
3. Coordinator → Notifications: expect a mandatory-course removal review alert. Follow it → approve or reject with a note. Advisor receives the existing decision notice. Reading the alert alone does not decide it.
4. To also test automatic slot-change closure, mark this student's schedule ready for review and submit a pending tutorial change as the removal student before requesting removal. Approval then produces a student slot-change rejection explaining that the course was removed. Its link opens the request history. The old review notice has no schedule link after the only course is removed.

## 11. Graduation-plan submission, rejection, resubmission and acceptance

1. Advisor → **Graduation Plans** → open **Notify plan**'s existing draft. It already assigns the only remaining course, `NTF 906`, to a valid future term.
2. Submit the draft. Coordinator gets **Graduation plan needs review** linking directly to the review detail page.
3. Coordinator → reject with a recognizable note. Advisor and plan student each get a rejection. The student's notice includes the note and has no destination link. In the coordinator inbox, refresh and verify the original submission has neither a destination link nor **Action required** while the plan is a private draft.
4. Advisor → open the returned draft → submit again. Coordinator gets a distinct new submission notice for the same plan. Mark the new notice read and the old one unread. **All** shows both, **Unread** shows the older submission without an action badge, and **Action required** shows only the newer submission for this plan. Verify the new link opens the review.
5. Coordinator → accept with a different note. Advisor and student each get a distinct acceptance notice. Student's link opens the accepted graduation plan. Neither submission needs action afterward.

## 12. Exit-exam requests and both decisions

1. Advisor → **Advising Students** → **Notify exit-approve** → the **Graduation plan** action on the student's overview. This opens a new unfinished plan. This student has exactly one remaining failed course, `NTF 907`.
2. Use the editor's **Request exit exam** controls. Choose **Not offered** and enter an explanation of at least 10 characters. This is a manual justification, not an offering-data assertion.
3. Coordinator gets **Exit-exam request needs review**. Follow its link directly to the request and approve with a note. After refreshing the inbox, check that the action badge is gone and the link still opens the decision record.
4. Exit-approve student gets the decision; the link opens their own exit-exam requests.
5. Repeat using **Notify exit-reject**, but reject as coordinator. Only that student gets the rejection.

## 13. Inbox controls, pagination, sound and recipient isolation

1. Inbox student → Notifications: 25 labelled history samples, 5 unread. **Load older notifications** must expose the older entries.
2. Mark one unread item read: count decreases. **Unread** excludes it, **All** retains it. Reading an already-read item must not change its original read time.
3. Mark all read. This must not approve or reject a request or remove financial work.
4. Log in as **Notify review** and find the first **Your schedule is ready for review** notice from section 6. Its action badge should be absent. Mark it **Unread** if needed. Enable **Sound on** and wait for the inbox count to load. In a separate advisor profile, mark the reopened draft **Ready for Student Review** again. This generates a second review notification for the same schedule.
5. At the next poll, expect one chime for the new unread notification. Refresh **All** and use the timestamps to distinguish the two review notices. Only the newest should show **Action required**. Mark the new notice read and confirm its action badge stays. In **Unread**, the old notice stays unbadged even with the new one hidden. Toggle the older notice read/unread to verify it never regains the badge. In **Action required**, only the newer review notice should appear.
6. Set **Sound off** as the review student. Advisor → process the schedule again. Verify that processing arrives without a chime and neither review notice still requires action after refresh. Reload and confirm the sound setting persists. Poll timing depends on browser throttling and audio permissions.
7. Across the tests, verify unrelated students, normal students for advising-only events, and unassigned advisors receive none of the corresponding notices. Each role can access its own inbox.

## 14. Negative deadline/email cases, replay and cleanup

**Reset deletes fixture UI progress, requests, financial outcomes, notifications and probation delivery history. Starting the backend afterward can send the real probation warning again.** Stop the backend first. Re-running without `--reset` preserves progress and does not replay email.

For the following negative reminder cases, seed while mode is `allowlist`, then set mode `off` before restarting the backend to avoid sending another real probation email:

```powershell
npm run seed:notifications-ui -- --reset --scenario=no-open
# Start backend with NOTIFICATION_EMAIL_MODE=off. No deadline reminders: all existing schedules are processed.

# Stop backend, restore allowlist mode for the seed, then:
npm run seed:notifications-ui -- --reset --scenario=outside-window
# Start backend with mode off. No deadline reminders: deadline is 72h away.

# Stop backend, restore allowlist mode for the seed, then:
npm run seed:notifications-ui -- --reset --scenario=expired
# Start backend with mode off. No deadline reminders: deadline is past; new advising requests are blocked.
```

Email-off behavior can also be checked using a reset default scenario followed by backend mode `off`: in-app probation/deadline alerts appear, but status is `skipped` and nothing is delivered. Restore mode `allowlist` afterward. Previously skipped notifications are not replayed by changing configuration alone.

To check pending-mail allowlist removal without delivering: seed/reset with the real account allowlisted; start the backend temporarily with SMTP credentials blank, wait for the probation email to become pending, then stop it. Empty the allowlist and restart: that pending email becomes skipped. The in-app warning remains. Restore your SMTP settings afterward. You cannot verify a staff mailbox's actual SMTP delivery with the single student account.

To return to a fresh complete workflow:

```powershell
# Backend stopped; restore allowlist mode and the intended test mailbox first.
npm run seed:notifications-ui -- --reset
```

To remove the fixture data:

```powershell
# Stop backend first; use the same dedicated database.
npm run seed:notifications-ui -- --cleanup
```

Cleanup deletes fixture-owned records, not the database. It refuses unrelated users/courses/terms. Finally restore your original development `MONGO_URI` and notification/SMTP configuration, then restart the backend. No application routes, permissions, email policy or mobile UI are changed by this fixture.
