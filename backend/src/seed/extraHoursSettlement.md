# Manual tests for advising student extra-hours settlement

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
