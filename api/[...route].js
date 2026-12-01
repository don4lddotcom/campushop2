import handler from '../server/router.js';

// We read the raw body ourselves (needed to verify Paystack webhook signatures).
export const config = { api: { bodyParser: false } };
export default handler;
