# Package 17: coordinator tools and offering duplication

Scope: requirements 24 and 122–126 only. Existing authentication, shared UI, offering rules, models and workflow constants are reused.

## Where to use it

- Coordinator dashboard: `/coordinator`. Select the term, filter student type, advisor, request type or status, and group the summary by student type, request type or advisor. Every student's status is derived from persisted schedules and requests at read time; this page does not write workflow state. Open a student from the list to inspect existing details.
- Coordinator/Administrator history: `/schedule-activity`, or the activity link in an advising student's details. Filters persist in the URL. Calendar dates are inclusive in Africa/Cairo, including DST changes. CSV exports every matching row in the same order, across all pages; timestamps in CSV are explicitly UTC. Spreadsheet formula-like cells are escaped.
- Administrator offering duplication: Course Offerings → Copy from previous term. Choose an existing target term and a previous academic year/season. Copies remain drafts, have zero assigned seats, retain teaching data and fresh identifiers, and show room/instructor conflict flags. Existing target offerings are skipped. A failed batch rolls back; concurrent conflicts return a retryable 409. Review and publish through the existing offering pages.

## API

| Route | Access | Contract |
| --- | --- | --- |
| `POST /api/course-offerings/duplicate` | Administrator | `{ sourceTerm, targetTerm }` returns copied drafts, conflict flags and skipped courses |
| `GET /api/coordinator/pending-work` | Coordinator | `term`, `groupBy`, `studentType`, `advisor`, `requestType`, `status`, `page` |
| `GET /api/schedule-activity` | Coordinator, Administrator | `student` (internal ID), `action`, `search`, `from`, `to`, `page` |
| `GET /api/schedule-activity/export` | Coordinator, Administrator | Same filters, exports all matching pages |

## Integration with the other packages

Package 16 owns processing and reopening actions. The Schedule model automatically appends their history when an existing advising schedule changes state through `save`, `updateOne`, `updateMany` or `findOneAndUpdate`. These transitions require a MongoDB transaction and a full staff snapshot (`processedBy` or `lastReopenedBy`). Reopening also requires `lastReopenReason`; the lifecycle caller owns revision and timestamp updates. History insertion participates in the same session and rolls back with the schedule. There is no manual history-creation endpoint. Initial historical inserts are not interpreted as new lifecycle actions; seed `insertMany` continues using its existing explicitly generated history.

The dashboard reads pending slot changes, mandatory removals, extra-hours decisions/settlement, submitted graduation plans and pending exit exams. Graduation and exit-exam requests are student-wide because their models have no scheduling term. Private graduation drafts are never returned. Financial reversals currently have no pending-request model; completed `FinancialRecord.reversal` data is not misrepresented as a new approval request. Other packages remain responsible for creating and deciding their requests and for payment activation and schedule validation.

## Verification

Pure rules and HTTP regressions can run without a database. Opt-in package integration tests use a random `acl_pkg17_*` database on the configured MongoDB server, never the database named in `MONGO_URI`; that temporary database is removed afterward.

From `backend`:

```powershell
node --test src/services/offeringDuplicationRules.test.js src/services/scheduleActivityService.test.js src/services/pendingWorkRules.test.js
$env:PACKAGE17_INTEGRATION='1'
node --test src/controllers/package17.integration.test.js
Remove-Item Env:PACKAGE17_INTEGRATION
```

From `frontend`, run `npm test`, `npm run build`, and `npm run lint`. Unrelated baseline lint failures are not repaired by this package. No live application data is seeded or reset by this work.
