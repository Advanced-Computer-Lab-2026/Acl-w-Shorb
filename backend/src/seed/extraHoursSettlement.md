# Manual tests for extra-hours settlement and financial records

## Set up the fixture

1. In `backend/.env`, use a MongoDB replica set or Atlas URI. Change the database name in the URI to an empty `usms_extra_hours_ui` or `usms_extra_hours_ui_<suffix>` database. Keep your JWT secret configured. Set `NOTIFICATION_EMAIL_MODE=off`, `PORT=5000`, and `CLIENT_URL=http://localhost:5173`. Stop any backend using the fixture database before seeding. Free port 5000 before starting the fixture backend, since the frontend sends API requests there.
2. For live Checkout tests, set `STRIPE_SECRET_KEY` to a Stripe sandbox secret key. With an empty key, you can still test wallet payments and deferrals. [Stripe sandbox testing](https://docs.stripe.com/testing)
3. From the repository root, open a PowerShell terminal and run:

   ```powershell
   cd backend
   node src/seed/extraHoursSettlement.js --dry-run
   node src/seed/extraHoursSettlement.js
   npm run dev
   ```

4. In a second terminal at the repository root, run `cd frontend` and `npm run dev`. Open `http://localhost:5173`. Keep the request URLs printed by the seed. Sign out before switching accounts or use separate browser profiles.
5. All accounts use `EXTRA_HOURS_UI_PASSWORD`, falling back to `SEED_PASSWORD` and then `Password123!`. To rerun from scratch, point the backend and seed to a new empty suffixed database.

For the staff tests, use the default seed and save the **Cairo filter date** and financial record URLs printed in the terminal. Run the list, search, filter, detail, and export checks before reversing charges or settling the original student fixtures so the initial counts match this guide. The staff fixtures use synthetic financial records and require no Stripe key. The `--without-installment` mode seeds the original student scenarios only.

| Login | Starting state |
| --- | --- |
| `eh.wallet@student.guc.edu.eg` | EGP 5,000 wallet, EGP 2,400 and EGP 800 approved requests |
| `eh.defer@student.guc.edu.eg` | EGP 1,000 wallet, EGP 2,400 approved request |
| `eh.gateway@student.guc.edu.eg` | Empty wallet, EGP 2,400 approved request |
| `eh.administrator@guc.edu.eg` | Can configure the term installment |
| `eh.advisor@guc.edu.eg` and `eh.coordinator@guc.edu.eg` | Fixture request author and approver |

## Approved quote, choices, and wallet

1. Sign in as the wallet student. Open **My Schedule** at `/student/schedule` and verify only EH 900 is scheduled. Open **Wallet** at `/student/transaction-history` and confirm EGP 5,000 with no debits.
2. Open **Extra Hours**, then **View settlement** for the three-hour request. Verify approval and **Awaiting Payment Choice**. Click **Show pricing details** to see the hourly rates and check these amounts in EGP:

   | Course | Hours | Per hour | Subtotal |
   | --- | ---: | ---: | ---: |
   | EH 901 | 1 | 800 | 800 |
   | EH 902 | 2 | 800 | 1,600 |
   | **Total** | **3** | | **2,400** |

3. Select **Add to next installment** and click **Save choice**. Refresh and verify the choice persists, the request still awaits payment choice, and its financial history is empty. Open the confirmation dialog and dismiss it. The schedule and wallet should stay the same.
4. Select **Pay now** and click **Change choice**. Click **Pay from wallet**, then confirm EGP 2,400. Expect **Paid**, one wallet debit, a wallet balance of EGP 2,600, and both courses on the schedule after reloading. Reopen the request and verify settlement controls are gone and the debit count stays at one.
5. Click **View receipt**, then download the PDF. Both should show **Payment receipt**, Wallet, the EGP 2,400 amount and the transaction reference.

## Deferral, insufficient balance, and history

1. In the wallet student's remaining EH 903 request, save **Add to next installment**. Click **Confirm and add to installment**, then **Confirm**. Verify **Deferred to Next Installment**, EH 903 on the schedule, and an EGP 800 **Outstanding** charge for **Extra Hours Test Installment**. The EGP 2,600 wallet balance and single debit should remain.
2. Open **View confirmation**, then download its PDF. Verify **Deferred-payment confirmation**, installment name, EGP 800 amount due, and confirmation date. Reopen the request to verify it cannot be settled again.
3. Go back to **Extra Hours**. In **Payment and deferred-charge history**, verify two rows from different requests. The paid row shows **Pay now** and a successful payment. The other shows **Add to next installment** and **Outstanding**. Open and download both documents from their respective rows.
4. Sign in as the insufficient-balance student. Try the wallet student's request URL and verify access is denied. On your own EGP 2,400 request, save **Pay now**. The EGP 1,000 wallet balance should disable **Pay from wallet**. Verify there are no debits or settlement records and EH 901 and EH 902 are absent from the schedule. Switch to deferral and confirm it. Check that the two courses appear, the wallet stays at EGP 1,000, and history contains one outstanding charge.

## Stripe cancellation, decline, and retry

1. Sign in as the gateway student. Save **Pay now** and click **Pay by card**. Use the Checkout back link without entering a card. If the link is absent, use your browser's Back button, then use **Cancel this card payment** on the request page. Expect **Cancelled**, no new courses, and no document. In browser DevTools, you can save the first card confirmation request's `recordId` for step 4.
2. Click **Retry by card**. Enter Stripe test card `4000 0000 0000 0002`, a future expiry and any three-digit CVC. After Stripe reports the decline, use its back link or return to the app and click **Cancel this card payment** to close the open Checkout. Expect **Failed**, no document and no new courses.
3. Click **Retry by card** again. Use Stripe test card `4242 4242 4242 4242` with a future expiry and any three-digit CVC. After Stripe returns you to the app, expect **Paid**, active courses, an unchanged wallet, and a receipt showing the card payment method and Stripe transaction reference. Download the PDF. In history verify the three separate attempts have Cancelled, Failed, and successful statuses. Card details are entered on Stripe's page. [Stripe test numbers](https://docs.stripe.com/testing)
4. After the successful retry, reopen the old return URL using the first attempt's ID and your request URL: `/extra-hours/<requestId>?checkout=cancel&record=<oldRecordId>`. Verify the request stays paid and only the successful attempt has a receipt action in history.

## Missing installment

1. Point `MONGO_URI` to a new empty database such as `usms_extra_hours_ui_noinstallment`. Run `node src/seed/extraHoursSettlement.js --without-installment` from `backend`, then restart the backend against that database.
2. Sign in as the wallet student and open the three-hour request. Verify deferral is unavailable and the installment message is visible. Save **Pay now** and verify wallet payment is offered. Keep the request unsettled for the next step.
3. Sign in as the Administrator and open **Academic Terms** at `/admin/terms`. Edit the current term and set an installment name and due date within the allowed range in the form. Save, then reload the student's request. Verify **Add to next installment** is available and confirmation uses the configured name and date.

## Staff financial record fixtures

Use `eh.coordinator@guc.edu.eg` and `eh.administrator@guc.edu.eg`. Both roles should be able to list, search, filter, open, and export at `/financial-records`. The fixtures below all have an EGP 2,400 quote for EH 901 and EH 902. To check a student's wallet, sign in as that student in a separate browser profile and open `/student/transaction-history`.

| Student login prefix at `student.guc.edu.eg` | Student ID | Reference | Initial state |
| --- | --- | --- | --- |
| `eh.refund` | `98-98204` | `TXN-EH-REFUND` | Paid from wallet, request already cancelled, EGP 600 balance with one debit |
| `eh.void` | `98-98205` | `DEF-EH-VOID` | Outstanding installment charge, request already cancelled, EGP 1,100 balance, one active addition and one pending addition |
| `eh.processed` | `98-98206` | `TXN-EH-PROCESSED` | Paid through the gateway, request already cancelled, processed schedule, EGP 100 balance |
| `eh.processed` | `98-98206` | `TXN-EH-PREV-FAILED`, `TXN-EH-PREV-CANCELLED` | Earlier attempts on the same request |
| `eh.settled` | `98-98207` | `DEF-EH-SETTLED` | Settled installment charge on a cancelled request, EGP 1,200 balance |
| `eh.direct` | `98-98208` | `TXN-EH-DIRECT` | Paid through the gateway, request still active, EGP 1,300 balance |
| `eh.attempts` | `98-98209` | `TXN-EH-EXPORT-001` through `TXN-EH-EXPORT-201` | 201 failed attempts on the printed Cairo filter date |
| `eh.attempts` | `98-98209` | `TXN-EH-BEFORE`, `TXN-EH-AFTER`, `TXN-EH-INITIATED` | Failed just before the filter day, failed at the following midnight, and initiated on the following day |
| `eh.directvoid` | `98-98210` | `DEF-EH-DIRECT` | Outstanding installment charge, request still active, EGP 1,400 balance |

### List, search, and detail

1. As Coordinator, open `/financial-records`. Expect **212 financial records**, 50 rows on the first page, and five pages. Verify that each row has a student and ID, request ID and courses, EGP amount, settlement option, reference, relevant date, and financial status. A **Paid** financial record may belong to an already-cancelled request.
2. Enter each value below in **Search records** and click **Apply filters**. Clear the previous filters between checks.

   | Search value | Expected results |
   | --- | --- |
   | `98-98206` or `98206` | Three records for the processed student |
   | The full request ID printed for `eh.processed@student.guc.edu.eg` | The same three records, all with that request ID. Try its last 12 characters to check substring matching. |
   | `TXN-EH-PROCESSED` or `staff_processed` | Only the gateway payment |
   | `  txN-eh-refund  ` | Only the wallet payment |
   | `DEF-EH-VOID` or `eh-void` | Only the outstanding deferred charge |
   | `eh-export` | 201 failed attempts across multiple pages |
   | `NO-MATCH-9988` or `.*` | No results, with **Export CSV** disabled |

3. Search for `98-98206`. Open the gateway payment by clicking the reference or by using Tab and Enter on the reference link. Verify the student, request, term, two courses, attempt 3, gateway reference, paid date, amount, and status history. Use **Back to financial records** and verify the search is still applied. Open the earlier failed attempt and verify the failure reason and absence of reversal controls.
4. Open `DEF-EH-VOID` from its filtered result. Verify the confirmed date, installment name, installment due date, document number, and **Outstanding** status. As Administrator, open the same detail URL directly and verify it matches. A valid-looking unused detail ID such as `000000000000000000000000` should give **Financial record not found**.
5. Sign in as the Advisor and then as an advising student. Confirm both the list and a copied staff detail URL are blocked. For an API permission check, requests to `/api/financial-records` should return 401 while signed out and 403 while signed in as either of those roles.

### Filters, Cairo dates, and export

1. Clear filters. Apply **Pay now** and verify 209 payments. Apply only **Next installment** and verify three charges, two **Outstanding** and one **Settled**. Apply **Pay now** with **Outstanding** and verify the empty state. Clear filters to recover.
2. Set **From date** and **To date** to the printed Cairo filter date. Expect **208 matches**. Search individually within that range for the following records.
   - `TXN-EH-REFUND` is included at Cairo midnight using its **Paid** date, even though it was created the previous day.
   - `DEF-EH-VOID` is included using its **Confirmed** date. The creation date and installment due date are different.
   - `TXN-EH-EXPORT-001` is included at Cairo midnight using its **Created** date. `TXN-EH-BEFORE` and `TXN-EH-AFTER` are excluded.
3. Clear the search and test open-ended ranges. With only **From date** set to the printed date, expect 210 records, including `TXN-EH-AFTER`. With only **To date** set to that date, expect 210 records, including `TXN-EH-BEFORE`. An end date earlier than the start should be blocked by the form. The same invalid range sent to the API should return 400.
4. Set the search to `98209`, both dates to the printed date, settlement option to **Pay now**, and status to **Failed**. Apply the filters. Expect **201 matches** over five pages. Click **Next** through to the fifth page, which should contain only `TXN-EH-EXPORT-001`. Open it and use **Back to financial records**. Verify the page and all filters are restored.
5. On that fifth page, edit the search field to a nonexistent ID without clicking **Apply filters**. Click **Export CSV**. Verify the downloaded CSV contains **201 data rows**, all for `98-98209`, and exactly one row for each reference from `TXN-EH-EXPORT-001` through `TXN-EH-EXPORT-201`. The before, after, and initiated references should be absent. Check the Arabic name, its literal quote marks and comma, the request ID, EGP amount, settlement option, Cairo date, and **Failed** status. This exercises both the 50-row UI page and the 200-row export fetch limit.
6. As Administrator, filter for `DEF-EH-SETTLED` and export. Verify one data row with **Settled** status, the deferred settlement option, and the deferred-charge reference. Apply a search that returns no results and confirm export becomes unavailable.

In PowerShell, substitute the path to your CSV to count and compare the exported rows.

```powershell
$rows = Import-Csv -LiteralPath '<downloaded CSV path>' -Encoding utf8
$rows.Count
($rows | Select-Object -ExpandProperty 'Financial reference' -Unique).Count
$rows | Group-Object 'Student ID', 'Status', 'Relevant date (Cairo)'
```

### Refund or void an eligible cancelled request

1. As Coordinator, open `TXN-EH-REFUND`. Verify **Request cancelled** is present and **Refund to wallet** is available. Confirm the student's wallet has EGP 600 and one original EGP 2,400 debit. Their schedule should show EH 900, EH 901, and EH 902.
2. Open **Refund to wallet**. With the reason empty or whitespace, **Confirm wallet refund** should be disabled. Enter a reason, click **Back**, and verify status and balance stay the same.
3. Reopen the form and confirm a refund with a distinct reason. Expect **Refunded**, reason, actor, timestamp, and a **Paid → Refunded** history entry. The student wallet should now show EGP 3,000 and one new EGP 2,400 credit. Reload the staff detail and verify the refund action is gone. In the student schedule, verify EH 900 remains and EH 901 and EH 902 are gone. In the staff student profile, open **View schedule history** and verify a single extra-hours revocation.
4. As Administrator, open `DEF-EH-VOID`. Verify **Request cancelled** and **Cancel deferred charge**. Confirm with a reason. Expect **Voided**, **Outstanding → Voided** in history, and the original installment details still visible on the historical record. Search with **Outstanding** and verify the record is gone from the outstanding results. Search with **Voided** and verify it is present. The student's wallet should stay at EGP 1,100 with no wallet activity. The active extra course and pending addition should both be revoked, with EH 900 preserved.
5. Filter for **Refunded** and then **Voided**. Reopen the records and export each filtered result. Check that the original references, amounts, and relevant dates are still present and the new status appears in each CSV.

To inspect the active and revoked schedule items, open the student's schedule as staff and look at the response for `GET /api/schedule/<student object ID>` in DevTools Network. The student profile URL provides the object ID. After an unprocessed reversal, verify the related items have `state: revoked` with cleared section assignments and `credit.approvedExtraHours` is zero. The baseline item stays active. The pending addition on the void fixture starts with no assigned seat.

### Reversal edge cases

Staff can also cancel an active request and reverse its charge in one action. As Administrator, open `TXN-EH-DIRECT`, verify there is no request cancellation date yet, and select **Cancel request and refund**. Confirm with a reason. Verify a cancellation date, a **Refunded** record, the revoked courses, and one EGP 2,400 credit that brings the wallet to EGP 3,700. As Coordinator, repeat the direct path with `DEF-EH-DIRECT` and **Cancel request and void charge**. Verify a cancellation date, a **Voided** record, revoked courses, and an unchanged EGP 1,400 wallet with no activity.

1. Use two browser profiles for **TXN-EH-PROCESSED**, one as Coordinator and one as Administrator. Open the refund form in both before submitting. Confirm both with different reasons, close together. Verify only one reversal succeeds. The other submission should report that the charge is no longer eligible. After refreshing both profiles, verify a single refund history entry and one EGP 2,400 wallet credit, bringing the balance to EGP 2,500.
2. For that processed student, check the schedule before reopening. EH 901 and EH 902 should still appear on the processed schedule. As Coordinator, open **View schedule** on the staff student profile, reopen with a reason, and confirm the extra additions are revoked in the reopened draft. The baseline remains. Verify the refund was recorded once and reopening creates no extra credit.
3. Open `DEF-EH-SETTLED`, `TXN-EH-PREV-FAILED`, `TXN-EH-PREV-CANCELLED`, and `TXN-EH-INITIATED`. Verify reversal controls are absent in each case. The settled charge belongs to a cancelled request and is already paid through the installment. The other records are gateway attempts that never succeeded.
4. For an API guard check, sign in as either staff role and open DevTools Console on the local frontend. Substitute the record ID from a detail URL in this command.

   ```js
   const response = await fetch('http://localhost:5000/api/financial-records/<recordId>/reversal', {
     method: 'POST',
     credentials: 'include',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({ reason: 'Verify the reversal guard' }),
   });
   console.log(response.status, await response.json());
   ```

   Use this only on the fixture database. Try an already refunded record, a voided record, and the settled charge. Each should return 409 and leave wallet, schedule, and history intact. A valid reason submitted as an Advisor or student should return 403. To test validation, use an empty, whitespace-only, or 2,001-character reason as staff and expect 400.
