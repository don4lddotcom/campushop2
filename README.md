# CampusHop (demo)

A demo of a campus ride-booking app: students book a keke or tricycle, riders accept, and riders get a wallet.
It is a plain React + Vite website. **There is no server, database or payment provider.** Accounts, rides and wallets are stored in the browser (localStorage), and the checkout is simulated.

## Run it

```bash
npm install
npm run dev
```

## Deploy on Vercel

1. Push this folder to GitHub.
2. On vercel.com choose Add New, then Project, import the repo, and click Deploy. No settings or environment variables are needed.

## Showing it

- **Two people at once:** open the site in two tabs of the **same browser**. Sign up as a student in one and as a rider in the other. They see each other's rides (a different browser or device will not, because the data lives in the browser).
- **One person alone:** use the "Demo:" buttons. As a student, "let a nearby rider accept" and "move to the next step". As a rider, "simulate a passenger request".
- Pay with the prefilled demo card, or try the Bank transfer and USSD tabs. No real money moves.
- Rider wallet: finish a trip, add a bank account under Profile, then withdraw (minimum N500).
- To start fresh, clear the site data for the page in your browser settings.
