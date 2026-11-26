# Validation and Ready for Student Review

Use the [setup and account list](README.md). Each case starts from a fresh seed unless a previous case is named. After a blocked action, close the confirmation, refresh, and verify the schedule is still in its original state.

## V1 — All issues appear together

1. As Advisor, open the **Schedule** page for `issues`. Verify **Draft**, **Fix 8 validation issues before processing**, and **30 selected / 24 allowed hours**.
2. Check the issue list against this table. The order may vary.

   | Issue | Expected detail |
   | --- | --- |
   | Missing mandatory course | `ASV 702` was failed and has a published offering |
   | Missing required slot | `ASV 703` needs a tutorial |
   | Missing required slot | `ASV 703` needs a lab |
   | Prerequisite not met | `ASV 705` requires `ASV 706` |
   | Unpublished offering | `ASV 705` has no published offering |
   | Timetable clash | `ASV 703` lecture 1 and `ASV 704` lecture 1 overlap on Saturday 08:15–09:45 |
   | No slot capacity | `ASV 703` lecture 1 is over capacity at 1/0 |
   | Credit-hour limit | 30 selected and 24 allowed |

3. Click **Mark ready for student review** and confirm. Expect all eight blockers in the refusal and Draft status after reload.
4. Under **Draft courses**, open **Manage slots** for `ASV 704`. On **Lecture**, choose lecture 2 via **Change**. Close the slot dialog and confirm that the clash alone disappears and the issue count drops to seven. Open the student’s **My Schedule** and confirm the Draft is hidden.

## V2 — Missing lecture and empty draft

1. As Advisor, open `incomplete`. Verify the one issue is a missing `ASV 701` lecture. Confirm Ready and verify it is refused.
2. Open **Manage slots** for `ASV 701`. Under **Lecture**, choose lecture 1 via **Assign**. Close the dialog and verify validation passes. The lecture ends at 10:00 and the tutorial starts at 10:00. Both must be accepted.
3. Open `empty`. Confirm Ready and expect the instruction to assign the required courses. Verify it remains Draft and invisible to the student. If its validation panel suggests it is ready for processing, capture that message as a UI discrepancy alongside the actual rejection.

## V3 — Full section and offering changes after the page loads

1. As Advisor, open `stale`. Verify `ASV 709` has no validation issue even though its assigned lecture holds its only seat. In another profile, Administrator → **Course Offerings** → search `ASV 709` → open the offering and verify remaining capacity is zero.
2. Leave the Advisor’s page open. As Administrator, try **Unpublish** for `ASV 709`. Expect the assigned-seat guard. In a second Advisor tab, open the same draft and use **Manage slots → Lecture → Remove** on lecture 1. Leave the original Advisor tab untouched.
3. As Administrator, retry **Unpublish** and verify the offering changes to Draft. In the original Advisor tab, confirm **Mark ready for student review** without refreshing. Expect both a missing lecture and an unpublished offering blocker. Reload and verify both appear in the draft’s issue panel.
4. As Administrator, **Publish** `ASV 709` again. As Advisor, reload and verify only the missing lecture remains. Assign lecture 1 again and confirm Ready. Verify the student can see `ASV 709` in **My Schedule**.

## V4 — Unavailable mandatory retake

1. As Coordinator, open `unavailable`. In **Mandatory courses**, verify that the failed `ASV 711` is listed as unavailable because it has no published offering. The draft contains only `ASV 701`.
2. Verify that the draft validation has no blocking issues. Confirm Ready, then confirm **Process schedule**. The resulting student schedule contains `ASV 701`.

## V5 — Advisor and Coordinator can mark Ready

Run these steps as the active Advisor with student `advisor`, then as Coordinator with student `coordinator`. Leave both students Ready for the processing guide.

1. As the student, open **My Schedule** and **Slot-change Requests**. Verify the timetable is hidden and **Request a change** cannot open a usable composer.
2. As staff, open the student's **Schedule**. Verify Draft, all three `ASV 701` components, and no blocking issues. Verify **Process schedule** and **Reopen schedule** are unavailable.
3. Open the same page in a second staff tab and open **Mark ready for student review** in both tabs. Confirm in the first tab, then in the stale second tab. Expect one success and an already-ready refusal in the stale tab. After reload, both tabs show **Ready for Student Review**. If you check the student’s **Notifications**, expect one new Ready notice for that revision.
4. As student, refresh **My Schedule**. Verify the lecture, tutorial, and lab are visible. The timetable has no edit controls. **Print / Save PDF** is unavailable. Open **Slot-change Requests → Request a change**, verify the assigned options are selectable, then cancel the composer.

## V6 — Role and schedule controls

1. As Administrator, open `incomplete` and then `staleprocess` from **Student Management**. Verify the Draft and Ready schedules can be inspected and neither offers advising transition controls.
2. As the nonmember Advisor, open `incomplete` from **Advising Students**. If the UI offers **Mark ready for student review**, try to confirm and expect a permission error. Verify Draft stays unchanged. Run V2 first so this case uses a complete draft.
3. As Coordinator, open `normal` from **Student Management**. Verify the processed standard timetable displays and none of the advising transition buttons are available. The normal student has no advising slot-change request page in the sidebar.
