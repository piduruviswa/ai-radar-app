import { serve } from '@hono/node-server';
import { appleFromEnv } from './apple.ts';
import { createApp, removeExpired } from './app.ts';
import { connect } from './db.ts';
import { feedSyncer } from './feed.ts';
import { resendMailer } from './mail.ts';

const env = process.env;
const port = Number(env.PORT || 8787);
const publicUrl = (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/+$/, '');
const db = connect(env.DATABASE_URL);
const syncFeed = feedSyncer(db, env.FEED_URL || 'https://raw.githubusercontent.com/piduruviswa/ai-radar-app/main/feed/feed.json');

const app = createApp({
  db, publicUrl, syncFeed,
  appRedirects: (env.APP_REDIRECTS || 'airadar://').split(',').filter(Boolean),
  clientIpHeader: env.CLIENT_IP_HEADER || '',
  supportEmail: env.SUPPORT_EMAIL || '',
  mail: env.RESEND_API_KEY && env.MAIL_FROM ? resendMailer(env.RESEND_API_KEY, env.MAIL_FROM) : null,
  google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? {
    clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET,
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token',
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
  } : null,
  apple: appleFromEnv(env),
});

const server = serve({ fetch: app.fetch, port }, () => console.log(`AI Radar server on ${publicUrl} (port ${port})`));

const hourly = () => { syncFeed(); removeExpired(db).catch(e => console.error('cleanup failed:', e.message)); };
hourly();
const timer = setInterval(hourly, 60 * 60_000);

for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => {
  clearInterval(timer);
  server.close(() => { db.end().finally(() => process.exit(0)); });
});
