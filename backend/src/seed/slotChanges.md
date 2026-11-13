# Slot-change UI demo data

Run from `backend/`, with `MONGO_URI` in `backend/.env` pointing to your development database. A current academic term must already exist. Use the same database as the running backend. MongoDB must support transactions (Atlas or a replica set), as required by slot-change withdrawal.

```sh
# Validate every fixture without connecting to MongoDB.
npm run seed:slot-changes -- --dry-run

# Populate/reset only the demo accounts, courses, schedules, and requests.
npm run seed:slot-changes

# Also reopen the current advising deadline for seven days, if needed.
npm run seed:slot-changes -- --open-deadline
```

`--open-deadline` changes the current term's deadline for **all students**. It deliberately bypasses the normal teaching-week deadline restriction for manual testing. The original deadline is backed up in a fixture-specific Setting document. Do this only in a development database. The script refuses writes when `NODE_ENV=production`.

All demo accounts use `SLOT_CHANGE_DEMO_PASSWORD`, falling back to `SEED_PASSWORD`, then `Password123!`. Log out before switching accounts, then open `/student/slot-changes/new` using **Slot-change Requests** in the student navigation.

| Student login | What to test |
| --- | --- |
| `slot.review@student.guc.edu.eg` | Pending lecture, Approved tutorial with Coordinator response and replacement, Rejected lab with Advisor response, Withdrawn lecture. Request another lab/tutorial/lecture and withdraw a pending request. |
| `slot.processed@student.guc.edu.eg` | Processed schedule disables new requests; approved request remains readable. |
| `slot.empty@student.guc.edu.eg` | Review-ready schedule with no requests; create the first request. |
| `slot.no-schedule@student.guc.edu.eg` | No schedule and no requests. |

Reviewer accounts are `slot.demo.advisor@guc.edu.eg` and `slot.demo.coordinator@guc.edu.eg`, using the same password. Their snapshots identify the reviewers in request responses; this script does not add a staff decision UI.

The demo courses are `SLOT 901` and `SLOT 902`. Each has lectures, tutorials, and labs, with two groups per component. Approved tutorial replacements are already reflected in the schedules; seat counts match all three demo schedules. The pending lecture on `SLOT 901` prevents a duplicate request until it is withdrawn. The rejected lab and withdrawn lecture can be requested again. Only Pending requests display a withdrawal action.

To test the closed-deadline message, populate without `--open-deadline` when the current deadline has passed. History and pending withdrawal still work. To test a failed request, use the browser's offline network mode after loading the page: the form should preserve your preference note.

Rerunning the script restores the original demo scenarios and resets requests created by these four demo students. It uses stable fixture IDs, checks for conflicting account/course identities, and writes atomically. Existing accounts, schedules, courses, and the current-term selection are preserved. New terms are not created.

Remove the demo data and restore the saved advising deadline:

```sh
npm run seed:slot-changes -- --cleanup
```

Cleanup leaves a deadline that an administrator subsequently changed untouched. Reset and cleanup refuse to proceed if a non-demo student uses a demo course.
