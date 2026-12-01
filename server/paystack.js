import crypto from 'node:crypto';
import { fail } from './http.js';

export const isMock = () => process.env.PAYMENTS_MODE === 'mock';
const base = () => process.env.PAYSTACK_BASE_URL || 'https://api.paystack.co';

async function call(method, path, body) {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) fail(503, 'Payments are not configured yet.');
  let res;
  try {
    res = await fetch(base() + path, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    fail(502, 'Could not reach the payment provider. Try again.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === false) fail(res.status >= 500 ? 502 : 402, json.message || 'The payment provider rejected the request.');
  return json;
}

const MOCK_BANKS = [
  { name: 'Access Bank', code: '044' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'Guaranty Trust Bank', code: '058' },
  { name: 'Kuda Bank', code: '50211' },
  { name: 'OPay', code: '999992' },
  { name: 'United Bank for Africa', code: '033' },
  { name: 'Zenith Bank', code: '057' },
];
let bankCache = null;

export async function listBanks() {
  if (isMock()) return MOCK_BANKS;
  if (bankCache && bankCache.at > Date.now() - 6 * 3600 * 1000) return bankCache.list;
  const list = [];
  let next = '';
  for (let i = 0; i < 6; i += 1) {
    const json = await call('GET', `/bank?country=nigeria&currency=NGN&use_cursor=true&perPage=100${next ? `&next=${encodeURIComponent(next)}` : ''}`);
    for (const b of json.data || []) list.push({ name: b.name, code: b.code });
    next = json.meta?.next;
    if (!next) break;
  }
  const unique = [...new Map(list.map((b) => [b.code, b])).values()].sort((a, b) => a.name.localeCompare(b.name));
  bankCache = { at: Date.now(), list: unique };
  return unique;
}

export async function resolveAccount(accountNumber, bankCode) {
  if (isMock()) return { account_name: 'TEST ACCOUNT HOLDER' };
  const json = await call('GET', `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`);
  return json.data;
}

export async function verifyTransaction(reference) {
  const json = await call('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
  return json.data;
}

export async function refundTransaction(reference) {
  if (isMock()) return { status: 'processed' };
  const json = await call('POST', '/refund', { transaction: reference });
  return json.data;
}

export async function createRecipient({ name, accountNumber, bankCode }) {
  if (isMock()) return `RCP_mock_${accountNumber}`;
  const json = await call('POST', '/transferrecipient', { type: 'nuban', name, account_number: accountNumber, bank_code: bankCode, currency: 'NGN' });
  return json.data.recipient_code;
}

export async function sendTransfer({ amountNaira, recipient, reference, reason }) {
  if (isMock()) return { status: 'success' };
  const json = await call('POST', '/transfer', { source: 'balance', amount: amountNaira * 100, recipient, reference, reason, currency: 'NGN' });
  return json.data;
}

export function validSignature(rawBody, signature) {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key || !signature) return false;
  const expected = crypto.createHmac('sha512', key).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
