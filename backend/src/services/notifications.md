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

## Workflows not present in this checkout

Refunds, deferred-charge cancellation and financial-reversal requests still have no action handlers.
When implementing them, call `notify` in the same transaction as the business write. Use
`REFUND_ISSUED` / `DEFERRED_CHARGE_CANCELLED` with the financial record, and
`FINANCIAL_REVERSAL_REQUESTED` with the financial record plus a unique request occurrence.
Include the outcome and response note in the message. Do not add polling over arbitrary document updates.

Run the focused tests from `backend`:

`node --test src/services/decisionNotifications.test.js src/services/notificationService.test.js src/services/notificationJobs.test.js src/controllers/notificationController.test.js src/controllers/slotChangeRequestController.test.js src/services/scheduleReadinessService.test.js src/services/scheduleProcessingService.test.js src/services/workflowService.test.js`
