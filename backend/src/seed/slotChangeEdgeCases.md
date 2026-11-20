# Slot-change meeting selection edge cases

This is an independent fixture script. It does not modify or invoke either existing seed. Its accounts, courses, IDs, and deadline backup use a separate namespace.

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

All accounts use `SLOT_EDGE_CASE_PASSWORD`, falling back to `SEED_PASSWORD`, then **`Password123!`**. Reviewer accounts are `slot.edge.advisor@guc.edu.eg` and `slot.edge.coordinator@guc.edu.eg`. Log out before switching accounts. Visit `/student/slot-changes/new` and click **Request a change** when available.

| Student login | Scenario and expected behavior |
| --- | --- |
| `slot.edge.repeated@student.guc.edu.eg` | Two courses, each with three lecture, three tutorial, and three lab meetings (18 slots). Click Lecture/Tutorial/Lab 2 or 3: course and timed option should fill, and exactly that meeting should highlight. Select another meeting in the form to move the highlight. Changing course clears it. |
| `slot.edge.pending@student.guc.edu.eg` | Same repeated meetings, with a pending EDGE 951 lecture and EDGE 952 lab request. All three meetings of each pending component must be disabled in both schedule and form. Other components remain selectable. Withdraw a pending request, reopen the form, and verify its meetings become available. |
| `slot.edge.dense@student.guc.edu.eg` | 28 meetings across all six teaching days and all five periods, including long course and room names. Check full-width layout, wrapping, highlight visibility, and absence of nested scrollbars on desktop. |
| `slot.edge.sparse@student.guc.edu.eg` | One lecture on Thursday in the last period; five days off. Only a Lecture option should appear, with no tutorial/lab options. |
| `slot.edge.empty@student.guc.edu.eg` | Ready-for-review schedule with zero courses/events. Opening the form should show the empty schedule state, no selectable courses, and disabled submission. This deliberately incomplete fixture is for UI testing. |
| `slot.edge.processed@student.guc.edu.eg` | Processed schedule; new requests/composer unavailable. |
| `slot.edge.no-schedule@student.guc.edu.eg` | No schedule; new requests/composer unavailable. |

The synthetic courses are `EDGE 951` through `EDGE 954`. Multiple slots are modeled as multiple **meetings of one assigned section**, matching the application schema. The numbered form options identify individual meetings; submitted requests still target the whole lecture/tutorial/lab component. After submitting one, all its meetings should be blocked until withdrawal or review.

Additional checks with the repeated-meeting account:

- Use Tab and Enter/Space to select schedule slots and timed radio options.
- Type a preference note, change the selected slot, and confirm the note remains.
- Send a request, verify the form closes/reset occurs, then reopen it to check pending restrictions.
- Enable browser offline mode after loading and submit: the error should preserve the note and selection. Restore the network before retrying.
- Test deadline closure by running without `--open-deadline` when the current deadline has passed. All new requests should be unavailable; pending withdrawal should remain available.

Rerunning resets these students' requests and fixture documents, including seat counts. Reset and cleanup also remove notifications for fixture accounts, notifications linked to their slot-change requests, and their schedule activity. Cleanup removes all schedules and requests belonging to these test students, plus the fixture courses, offerings, sections, and users. Other accounts, the original seed's fixtures, and current-term selection are preserved. Both operations refuse to proceed if an outside student has been assigned one of these test courses.

`--dry-run` checks all 35 documents against model validation, expected meeting counts, non-overlapping grid cells, and section seat counts. It does not test a live database or browser. The script does not send email; normal application actions may invoke your configured notification delivery.
