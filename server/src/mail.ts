export type Mailer = (to: string, subject: string, text: string) => Promise<void>;

export function resendMailer(apiKey: string, from: string): Mailer {
  return async (to, subject, text) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!res.ok) throw Object.assign(new Error('Mail service refused'), { code: `HTTP ${res.status}` });
  };
}
