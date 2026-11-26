# Processing and reopening

Use the [setup and account list](README.md). Complete V5 in [Validation and Ready](01-validation-and-ready.md) first. Refresh the staff Schedule page after another role changes a request. When Process is refused, confirm that the schedule stays Ready and there is no new Processed entry in **View schedule history**.

## P1 — Resolve every slot-change request

1. As student `coordinator`, go to **Slot-change Requests → Request a change**. Select the `ASV 701` lab, add the note `Coordinator lab test`, and click **Submit**. Leave it Pending for now.
2. As student `advisor`, submit one request for the `ASV 701` tutorial and a second for the lecture. Verify both are **Pending** in the request list. If you open the composer for the same assigned meeting again, verify it cannot submit a duplicate.
3. As Advisor, go to `advisor` → **Schedule → Process schedule** and confirm. Expect **Resolve every pending slot-change request**.
4. As Advisor, open **Slot-change Requests**, find the student’s tutorial request, select **tutorial 2**, and click **Approve selected slot → Approve**. Refresh **My Schedule** as the student and confirm tutorial 2 replaced tutorial 1. As Advisor, attempt Process again and expect the same blocker because the lecture request is still Pending.
5. As student `advisor`, find the lecture request and choose **Withdraw**. Confirm if prompted. Verify the row moves to history as Withdrawn and the lecture assignment stays the same.
6. While the coordinator student’s lab request is still Pending, confirm **Process schedule** for `advisor`. It must succeed. For the duplicate Process check, open the confirmation in two Advisor tabs before confirming the first. Confirm the second without reloading and expect a refusal, then verify one Processed history entry for version 1.
7. As Coordinator, open **Slot-change Requests** and reject the `coordinator` student’s lab request with the note `Keep lab 1`. Verify the request and response as the student. Confirm **Process schedule** on that student's record as Coordinator. Lab 1 must remain in the final timetable.

## P2 — Final visibility, PDF, and a previously opened composer

1. For either lifecycle student, before confirming Process in P1, leave a student tab open with a new slot-change composer and an assigned meeting selected. Leave it unsent so it does not block processing.
2. After staff confirms Process, submit from the stale composer if it is still enabled. Expect refusal and verify the request list has no new Pending request. Then reload **Slot-change Requests** and click **Request a change**. Expect the processed-state explanation and no usable composer.
3. As the same student, open **My Schedule → Print / Save PDF**. Choose **Save as PDF** in the browser print dialog, then open the saved file. Verify `ASV 701` and the final assigned lecture, tutorial and lab appear with the same days, times, and rooms as the student’s timetable. For `advisor`, expect tutorial 2 on Monday at 10:00.

## P3 — Pending mandatory removal

1. As Advisor, open `removal` → **Schedule**. Confirm Ready. In the **Mandatory courses** panel, open the removal action on `ASV 702`, choose **Wrongly mandatory: eligible for the first makeup**, enter `The student can sit a first makeup.`, then click **Send to Coordinator**.
2. Attempt Process. Expect the required-approval blocker.
3. As Coordinator, open **Mandatory Removals**, select the request for `98-97009`, and choose **Approve removal** with a response note. Refresh the staff Schedule page and verify the timetable no longer includes `ASV 702` and still includes `ASV 701`.
4. Confirm Process. Verify the student’s final timetable contains `ASV 701`.

## P4 — Pending extra-hours approval and wallet payment

1. As Advisor, open `wallet` → **Schedule**. The draft has the complete 24-credit `ASV 707` baseline. Confirm Ready.
2. As Advisor, open **Extra-hours Requests → Request extra hours**. Find student `98-97010`, select only `ASV 708`, and click **Check eligibility and cost**. Verify 3 hours and EGP 2,400, then click **Submit request**.
3. As student `wallet`, submit a slot-change request for the `ASV 707` lecture. As Advisor, confirm Process and verify both the pending slot-change and required-approval messages.
4. As Coordinator, open **Extra-hours Requests**, select the Pending request for `98-97010`, enter a note, and click **Approve request**. As Advisor, attempt Process again. Expect the pending slot-change and payment-settlement messages. The approval message should clear.
5. As student, withdraw the lecture change. Attempt Process as Advisor and verify that only the payment-settlement blocker remains. As student, open the approved request under **Extra-hours Requests**, select **Pay now**, and click **Save choice**. Attempt Process again before paying and expect the same blocker.
6. As student, click **Pay from wallet** and confirm. Expect a successful EGP 2,400 payment and a remaining balance of EGP 7,600. As Advisor, refresh the schedule and verify the `ASV 708` lecture is present and the schedule has 27 selected hours against 24 standard plus 3 approved hours. Process and confirm both courses appear in the student’s final schedule.

## P5 — Unconfirmed installment choice and prior payment outcomes

1. For `defer`, as Advisor confirm Ready, then submit the same `ASV 708` extra-hours request using student `98-97011`. Approve the request as Coordinator. Verify processing is blocked before the student makes a payment choice.
2. As student, select **Add to next installment** and click **Save choice**, then pause before confirming. Attempt Process as staff and verify settlement still blocks it.
3. As student, click **Confirm and add to installment** and confirm in the dialog. Verify the outstanding EGP 2,400 amount and **ASV test installment**. Confirm Process as staff and verify the final schedule includes both courses.
4. Open `failed` and `cancelled` independently. Each already starts Ready with one labelled historical attempt under **Transaction History**. For each student, attempt Process before retrying and verify the settlement blocker.
5. For `failed`, pay from the synthetic wallet. For `cancelled`, select **Add to next installment**, click **Change choice**, then confirm the installment. Verify the past failed or cancelled attempt still appears, the new settlement is visible, and staff can now process each schedule with both courses.

## P6 — Refresh validation at Process

1. As Coordinator, open `staleprocess` → **Schedule**. This fixture starts Ready with an old passing validation result and no lab on `ASV 701`.
2. Confirm Process. Expect the missing lab message, continued Ready status, and no new Processed history entry. The stored passing result alone must never allow finalization.

## R1 — Required reason, history, and hidden reopened draft

1. After P1 and P2, inspect the processed schedule for `advisor` as Administrator and confirm **Reopen schedule** is unavailable. Open the same schedule as Advisor. Open **Reopen schedule**, then click **Cancel**. Open it again and try to submit with an empty reason, then spaces only. Expect the form to refuse both and show the appropriate required input feedback. The schedule stays Processed and no new Reopened entry appears.
2. Open **Reopen schedule** in two Advisor tabs. In the first, enter `  Move the lab to the alternate slot  ` and confirm. In the second, enter a reason and confirm without reloading. Expect refusal in the stale tab. Refresh the staff Schedule page to verify **Draft**, version 2, and only one new Reopened entry.
3. As Coordinator, open the student record’s **View schedule history**. Verify the original Processed entry and the new Reopened entry with version 2, the Advisor, timestamp, and trimmed reason `Move the lab to the alternate slot`. As student, reload **My Schedule** and the slot-change route. Confirm the timetable is hidden, the PDF control is unavailable, and the composer cannot submit.
4. As Advisor, open **Manage slots** for `ASV 701`, choose **Lab → Remove** on lab 1, close the dialog, then confirm Ready. Verify the missing lab blocker. Open **Manage slots** again, assign lab 2, and confirm Ready. As student, verify lab 2 on Wednesday at 08:15 and the request composer is available again.
5. Confirm Process as Advisor. Verify the new PDF has lab 2 and tutorial 2, and Schedule History contains the new Processed entry for version 2.

## R2 — Coordinator can reopen at the reason-length boundary

1. Open the processed schedule for `coordinator` as Coordinator. In **Reopen schedule**, paste 1,001 non-space characters. The counter must stop at 1,000. Submit that accepted 1,000-character reason.
2. Verify Draft version 2, student visibility removed, and the full accepted reason in **View schedule history**. Confirm Ready and Process again as Coordinator, checking that student visibility returns at Ready and a final PDF can be saved after Process.
