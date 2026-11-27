# Slot-change meeting selection edge cases

These fixtures are test-only: the main `npm run seed` does not include them (their synthetic CS 7 courses would otherwise join every CS 7 schedule template). Run the standalone script below after a seed to add the guided account `slot.edge.guided@student.guc.edu.eg`, the other edge cases and the Slot Edge reviewer accounts, or to reset their demo requests.

After the main seed, run `npm run seed:open-advising` on your development database if the advising deadline has passed and you want to submit a new request. The main seed loads the stored deadline so you can also test the closed state as seeded.

Run these commands from `backend/`. Configure `MONGO_URI` in `backend/.env` to use the same development database as the backend. A current academic term must already exist. MongoDB must support transactions (Atlas or a replica set). Writes are refused when `NODE_ENV=production`.

```powershell
# Validate models and scenario invariants offline; no database connection or writes.
node src/seed/slotChangeEdgeCases.js --dry-run

# Create/reset only these edge-case fixtures.
node src/seed/slotChangeEdgeCases.js

# If the advising deadline has passed, optionally open it for seven days.
node src/seed/slotChangeEdgeCases.js --open-deadline

# Remove this script's data and restore its saved deadline, if any.
node src/seed/slotChangeEdgeCases.js --cleanup
```

`--open-deadline` affects **all students in the current term**. It backs up the original deadline, bypasses term validation for manual testing, and restores it on cleanup only if nobody has since changed it. Do not combine deadline overrides from different seeds: clean up the existing `slotChanges.js` override first, and clean up this override before using that seed's override. Without this flag, term data is untouched.

All accounts use `SLOT_EDGE_CASE_PASSWORD`, falling back to `SEED_PASSWORD`, then **`Password123!`**. Reviewer accounts are `slot.edge.advisor@guc.edu.eg` and `slot.edge.coordinator@guc.edu.eg`. Log out before switching accounts. Open **Slot-change Requests** in the student navigation to start the guided form when the window is open.

| Student login | Scenario and expected behavior |
| --- | --- |
| `slot.edge.guided@student.guc.edu.eg` | Ready for review with a pending request for **EDGE 951 Tutorial 2**. Tutorials 1 and 3 remain selectable. Complete the three steps, confirm the receipt shows the exact meeting, and track both requests under **Pending**. |
| `slot.edge.repeated@student.guc.edu.eg` | Two courses, each with three lecture, three tutorial, and three lab meetings (18 slots). Select a meeting in the timetable and verify the note step shows its course, group, time, and room. Go back to pick a different meeting. |
| `slot.edge.pending@student.guc.edu.eg` | Same repeated meetings, with legacy pending EDGE 951 lecture and EDGE 952 lab requests. All three meetings in each affected component are disabled. Withdraw a pending request and verify that its meetings become available. |
| `slot.edge.dense@student.guc.edu.eg` | 28 meetings across all six teaching days and all five periods, including long course and room names. Check the timetable layout and text wrapping. |
| `slot.edge.sparse@student.guc.edu.eg` | One lecture on Thursday in the last period; five days off. Only a Lecture option should appear, with no tutorial/lab options. |
| `slot.edge.empty@student.guc.edu.eg` | Ready-for-review schedule with zero courses/events. Opening the form should show the empty schedule state, no selectable courses, and disabled submission. This deliberately incomplete fixture is for UI testing. |
| `slot.edge.processed@student.guc.edu.eg` | Processed schedule; new requests/composer unavailable. |
| `slot.edge.no-schedule@student.guc.edu.eg` | No schedule; new requests/composer unavailable. |

The synthetic courses are `EDGE 951` through `EDGE 954`. Each timetable choice represents one meeting of an assigned section. A guided request blocks that meeting until withdrawal or review. A legacy pending request without a meeting ID blocks the whole assigned section.

Additional checks with the repeated-meeting account:

- Use Tab and Enter/Space to select a timetable slot, then check that focus moves to the note step.
- Type a preference note, change the selected slot, and confirm the note remains.
- Send a request, verify the receipt, then choose **Request another change** to check the pending restriction.
- Enable browser offline mode after loading and submit: the error should preserve the note and selection. Restore the network before retrying.
- Test deadline closure with no active deadline override when the effective advising deadline has passed. The guided account shows its assigned timetable and existing requests. Pending withdrawal remains available.

Rerunning resets these students' requests and fixture documents, including seat counts. Reset and cleanup also remove notifications for fixture accounts, notifications linked to their slot-change requests, and their schedule activity. Cleanup removes all schedules and requests belonging to these test students, plus the fixture courses, offerings, sections, and users. Other accounts, the original seed's fixtures, and current-term selection are preserved. Both operations refuse to proceed if an outside student has been assigned one of these test courses.

`--dry-run` validates the fixture documents, meeting counts, timetable cells, seat counts, and the guided account's pending meeting. Normal application actions may invoke your configured notification delivery.
