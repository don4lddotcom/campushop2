# CampusHop

Students book and pay for a keke or tricycle ride to class. Riders sign up, go online, accept paid bookings and withdraw their earnings to a bank account.

- **Frontend:** React + Vite (`src/`)
- **Backend:** Vercel serverless function (`api/[...route].js` -> `server/`)
- **Database:** any Postgres (Neon, Supabase, Vercel Postgres). Locally an embedded Postgres is used, so there is nothing to install.
- **Payments:** Paystack (card, bank transfer, USSD), refunds, rider payouts

## Try it locally (no accounts needed)

```bash
npm install
npm run dev        # website on http://localhost:5173, API on :3001
```

With no Paystack keys, payments run in **simulated mode** ("Pay N550 (simulated)"), so you can test the whole flow:
open two browsers (or one normal and one private window), sign up as a student in one and a rider in the other.

Run the automated API tests with `npm test`.

## Go live on Vercel (with real Paystack payments)

### 1. Database (free)
1. Create a project at https://neon.tech (or Supabase) and copy the **connection string**.
2. Create the tables once:
   ```bash
   DATABASE_URL="postgres://..." npm run db:setup
   ```

### 2. Paystack
1. Create an account at https://paystack.com and open **Settings > API Keys & Webhooks**.
2. Use your **Test** keys first (`sk_test_...` and `pk_test_...`).
3. Set the **Test Webhook URL** to `https://YOUR-APP.vercel.app/api/paystack/webhook`.
4. For rider withdrawals to work, in Settings > Preferences turn **off** "Require OTP for transfers" (otherwise transfers wait for approval). Live transfers also need your Paystack business to be verified and funded.

Paystack test cards: https://paystack.com/docs/payments/test-payments/

### 3. Deploy
1. Push this folder to GitHub, then on https://vercel.com choose Add New > Project and import it.
2. Add these **Environment Variables**:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | your Postgres connection string |
   | `JWT_SECRET` | a long random string: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `PAYSTACK_SECRET_KEY` | `sk_test_...` |
   | `PAYSTACK_PUBLIC_KEY` | `pk_test_...` |

3. Click Deploy.

To accept real money later, switch both keys to your **live** keys and set the **Live Webhook URL** the same way.

## How money moves

1. The student pays **fare + N50 service charge** through Paystack. The server sets the price, never the browser, and re-checks the payment with Paystack before the ride is released to riders.
2. When the rider completes the trip, the **fare** is added to the rider's wallet. CampusHop keeps the N50 service charge.
3. Cancel before a rider accepts: the full amount is refunded through Paystack.
4. Rider withdraws (minimum N500): a Paystack transfer is sent to their verified bank account. If it fails, the money returns to their wallet.

## Security notes

Passwords are hashed (bcrypt), sessions are httpOnly cookies, state-changing requests must be same-origin JSON, webhooks are signature-checked, and prices/amounts are verified on the server. The login throttle is in memory, so for a busy production site add a proper rate limiter.
