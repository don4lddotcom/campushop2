let loading;

function loadScript() {
  if (window.PaystackPop) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://js.paystack.co/v1/inline.js';
      s.onload = resolve;
      s.onerror = () => {
        loading = null;
        reject(new Error('Could not load the payment window. Check your connection and try again.'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// Opens Paystack's checkout (card, bank transfer, USSD). The server re-checks the payment; we never trust this callback alone.
export async function openPaystack({ key, email, amountKobo, reference, onSuccess, onClose }) {
  await loadScript();
  const handler = window.PaystackPop.setup({
    key,
    email,
    amount: amountKobo,
    currency: 'NGN',
    ref: reference,
    channels: ['card', 'bank', 'ussd', 'bank_transfer'],
    callback: () => onSuccess(),
    onClose: () => onClose(),
  });
  handler.openIframe();
}
