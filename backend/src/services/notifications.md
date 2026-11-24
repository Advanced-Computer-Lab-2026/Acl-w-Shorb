# Notifications

Existing workflow writes call `notify(type, context, { session })` in their MongoDB transaction.
Recipients come from the persisted student and active staff roles, never the request body.
The unique `dedupeKey` includes the occurrence and recipient; repeated schedule transitions use the schedule revision.

`server.js` starts a non-overlapping background tick every minute. It generates grouped deadline reminders,
checks completed probation standings hourly, and delivers queued email. Multiple server processes claim
email records using expiring leases. SMTP delivery is at least once: a crash after SMTP acceptance and
before recording success can cause a duplicate.

Notification email is limited to probation warnings and deadline reminders.
`NOTIFICATION_EMAIL_MODE` controls who can receive it:

- `allowlist` (default): only explicitly configured addresses; use this while testing.
- `all`: every eligible account can receive notification email, regardless of the allowlist.
- `off`: disable notification email, retaining in-app notifications. Unknown modes also disable delivery.

For launch, set `NOTIFICATION_EMAIL_MODE=all` in the backend environment and restart the backend.
Existing academic, account-status and workload eligibility rules still apply. This enables future
notifications and eligible pending deliveries; previously skipped notifications are not replayed.

In allowlist mode,
Set `NOTIFICATION_EMAIL_ALLOWLIST=actual-account@student.guc.edu.eg` using existing account
addresses (comma-separated, trimmed and case-insensitive exact matches; no wildcards or domains).
An empty or missing allowlist disables notification email while retaining in-app notifications.
Restart the backend after changes. Eligibility is checked again against the current account address
before delivery, so removing an address blocks pending mail. Adding an address enables future
notifications; skipped notifications are not replayed. Password-reset and advisor-membership emails
are unaffected. Configure `SMTP_USER` and `SMTP_PASS`
using the existing Gmail transport. Missing credentials print development output and defer delivery;
they never mark an email or probation warning sent. Five delivery failures leave a failed record with
the last error. After correcting SMTP, an operator can reset that record's email status to pending and
clear nextAttemptAt to retry; no public email-administration endpoint is exposed.

The existing unique notification index must be present. Inbox access, unread counts and read updates
are scoped to the authenticated recipient. Read status does not change the source request's status.

## Decision workflows

Slot-change approval and rejection notify the owning advising student with the outcome, replacement
slot (on approval), and optional response note. These notifications use the shared service inside the
decision transaction and link to the student's slot-change history.

Graduation-plan acceptance and rejection notify both the creating Advisor and the owning advising
student. Decision keys include the persisted history length, so rejection, resubmission and another
decision produce separate notifications. Both outcomes include the Coordinator's response note.
Students get a link only for acceptance; rejected drafts stay private to their Advisor. New plan
submission notifications link directly to the Coordinator review page. These events remain in-app
only and do not change notification-email configuration.

## Financial notifications

Successful wallet refunds and deferred-charge cancellations notify the owning advising student with
the financial reference, amount and reason, in the same transaction as the financial change. A failed
notification write aborts that transaction. Repeated reversal attempts do not create duplicate alerts.

The existing minute job also reconciles the specific pending-reversal state: an approved extra-hours
request was cancelled, still points to an active reversible financial record, and has not been revoked.
Active coordinators receive one `FINANCIAL_REVERSAL_REQUESTED` notification per financial record.
The inbox derives its Action required label from the current request and financial record, so it clears
after reversal. Ordinary paid requests and failed/cancelled gateway attempts do not create reversal work.
A staff reversal completed immediately sends the student outcome; it creates no pending coordinator work.

When course removal or reversal automatically rejects pending slot-change requests, the student also
receives the rejection and explanation. These notifications commit with the course/schedule change.

## Requirement coverage

| Recipient | Notification triggers |
| --- | --- |
| Normal student | Own swap opened; swap completed for each participant; standard schedule processed |
| Advising student | Schedule ready for review, processed or reopened; slot-change and extra-hours decisions; payment outcomes; deferred charge creation/cancellation; refunds; graduation-plan and exit-exam decisions |
| Advising student (email) | Second consecutive completed regular probation semester; Summer excluded, one warning per qualifying streak |
| Advisor | Student assignment; assigned student's slot-change submission or withdrawal |
| Coordinator | Graduation-plan submission; actionable exit-exam, mandatory-removal, extra-hours and financial-reversal requests |
| Advisor / Coordinator (email and in-app) | One grouped reminder in the 48-hour window before the advising deadline, only while open advising schedules remain in scope |

All event recipients are resolved from persisted ownership/assignment and role eligibility. Notification
emails remain restricted by the configured delivery mode and allowlist. In-app notifications remain
available when email is disabled. Sound remains a separate browser/account preference on the inbox.

Run the focused tests from `backend`:

`node --test src/services/financialNotifications.test.js src/services/decisionNotifications.test.js src/services/notificationService.test.js src/services/notificationJobs.test.js src/controllers/notificationController.test.js src/controllers/slotChangeRequestController.test.js src/services/scheduleReadinessService.test.js src/services/scheduleProcessingService.test.js src/services/workflowService.test.js`

The isolated financial integration suite checks concurrent reversals, student notifications, automatic
slot-change rejection, and full rollback on a notification-storage failure. It requires MongoDB with
transactions: `FINANCIAL_REVERSAL_INTEGRATION=1 node --test src/controllers/financialReversal.integration.test.js`
(set the variable using your shell's syntax). The suite creates and removes its own randomly named test database.
