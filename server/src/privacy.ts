const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export const privacyPage = (support: string) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>AI Radar privacy policy</title>
<style>:root{color-scheme:light dark}body{font:17px/1.55 system-ui,sans-serif;max-width:640px;margin:0 auto;padding:32px 20px}h1{font-size:28px}h2{font-size:19px;margin-top:28px}</style>
<h1>AI Radar privacy policy</h1>
<p>You can read AI Radar without an account. In that case, what you read, save and try stays on your phone.</p>
<h2>What we store if you create an account</h2>
<ul><li>Your email address, and your name if you give it or Google shares it.</li>
<li>Your password in scrambled form that can't be turned back into the password. If you use Google, we never see your Google password and we don't keep access to your Google account.</li>
<li>What you do in the app while signed in: when you open it, which days and items you open, and what you mark as read, saved or tried.</li></ul>
<h2>How we use it</h2>
<p>To keep your bookmarks and reading history on your account, to send the email codes you ask for, and to understand how the app is used. We don't sell your data or use it for advertising.</p>
<h2>Who handles it</h2>
<p>The companies that host our server and database, our email delivery service, and Google if you choose Google sign-in. They must protect it as this policy describes. Articles and videos open on other websites, which have their own policies.</p>
<h2>How long we keep it</h2>
<p>Until you delete your account. In the app, open Settings, then Account, then Delete account. This removes your account, bookmarks, reading history and activity from our database straight away. Database backups expire on their own schedule.</p>
<h2>Contact</h2>
<p>${support ? `Questions or requests: <a href="mailto:${esc(support)}">${esc(support)}</a>` : 'Questions or requests: use the support link on our App Store page.'}</p></html>`;
