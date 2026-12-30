// Shared request handling: allowed methods, same-site checks, JSON, cookies and errors.
export class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const origin = () => process.env.APP_ORIGIN || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
const secure = () => origin().startsWith("https:");

export const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers } });

export const redirect = (location, cookies = []) => {
  const headers = new Headers({ location, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
};

export const route = methods => ({
  async fetch(request) {
    try {
      const handler = methods[request.method];
      if (!handler) return json({ error: "Not allowed." }, 405, { allow: Object.keys(methods).join(", ") });
      if (request.method !== "GET" && request.headers.get("origin") !== origin()) throw new Refuse(403, "This request didn't come from the Snow Bar site.");
      return await handler(request, new URL(request.url));
    } catch (e) {
      if (e instanceof Refuse) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on our side. Try again in a moment." }, 500);
    }
  }
});

export async function readJson(request, limit = 16_000) {
  const text = await request.text();
  if (text.length > limit) throw new Refuse(413, "That's too much data.");
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch { /* refused below */ }
  throw new Refuse(400, "That request couldn't be read.");
}

const cookieName = name => (secure() ? "__Host-" : "") + name;
export const setCookie = (name, value, seconds) => `${cookieName(name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure() ? "; Secure" : ""}`;
export const clearCookie = name => setCookie(name, "", 0);
export function getCookie(request, name) {
  const want = cookieName(name) + "=";
  return (request.headers.get("cookie") || "").split("; ").find(c => c.startsWith(want))?.slice(want.length) || null;
}
