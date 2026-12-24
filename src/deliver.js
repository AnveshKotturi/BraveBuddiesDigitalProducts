// Delivery email via Resend. Throws on a non-2xx response so callers (workflow step / release) can retry or report it.
export async function sendBookEmail(env, { id, email, title, childName }) {
  if (!email || !env.RESEND_API_KEY || !env.EMAIL_FROM || !env.SITE_URL) return false;
  const link = `${env.SITE_URL.replace(/\/$/, "")}/order.html?id=${id}`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: email,
      subject: `Your book is ready: ${title}`,
      html: `<p>Hi!</p><p>${childName}'s Brave Buddies book is ready.</p><p><a href="${link}">Open your book</a> to download the PDF.</p><p>Sweet dreams,<br/>Brave Buddies</p>`,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return true;
}
