// Usage: npm run telegram:webhook -- https://your-site.vercel.app
// While a webhook is set, the bot no longer answers through local polling.
import 'dotenv/config';

const site = process.argv[2];
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = process.env;
if (!site?.startsWith('https://') || !token || !secret) {
  throw new Error('Pass an https:// site URL and set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET.');
}
const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: new URL('/api/telegram/webhook', site).href,
    secret_token: secret,
    allowed_updates: ['message'],
  }),
});
const data = await res.json();
console.log(data.ok ? 'Telegram webhook is set.' : `Telegram error: ${data.description}`);
if (!data.ok) process.exitCode = 1;
