// A stand-in for Telegram's sign-in and bot, for local testing only. It never runs on the live site.
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

export const PEOPLE = {
  hana: { sub: "9001", id: 1001, name: "Hana", phone_number: "251911000001" },
  dawit: { sub: "9002", id: 1002, name: "Dawit", phone_number: "251911000002" },
  meron: { sub: "9003", id: 1003, name: "Meron", phone_number: "251911000003" },
  yonas: { sub: "9004", id: 1004, name: "Yonas", phone_number: "251911000004" },
  staff: { sub: "9009", id: 1009, name: "Counter staff", phone_number: "251911000009" },
  nophone: { sub: "9010", id: 1010, name: "No phone shared" }
};

export async function startFakeTelegram({ port = 0, clientId = "777", clientSecret = "test-secret" } = {}) {
  const { publicKey, privateKey } = await generateKeyPair("RS256"), other = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const codes = new Map(), fake = { messages: [], refuseMessages: false, tamper: {} };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, fake.issuer), json = (code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
    let body = ""; for await (const part of req) body += part;
    if (url.pathname === "/.well-known/jwks.json") return json(200, { keys: [jwk] });
    if (url.pathname === "/auth") {
      const q = url.searchParams, who = q.get("as");
      if (!who) {
        const links = Object.entries(PEOPLE).map(([key, p]) => { const u = new URL(url); u.searchParams.set("as", key); return `<p><a href="${u.href.replaceAll("&", "&amp;")}">${p.name}</a></p>`; }).join("");
        return res.writeHead(200, { "content-type": "text/html" }).end(`<title>Pretend Telegram</title><h1>Pretend Telegram</h1><p>Local testing only. Sign in as:</p>${links}`);
      }
      const code = randomBytes(12).toString("hex"), back = new URL(q.get("redirect_uri"));
      codes.set(code, { who, challenge: q.get("code_challenge"), redirect: q.get("redirect_uri") });
      back.searchParams.set("code", code); back.searchParams.set("state", q.get("state"));
      return res.writeHead(302, { location: back.href }).end();
    }
    if (url.pathname === "/token") {
      const f = new URLSearchParams(body), grant = codes.get(f.get("code")); codes.delete(f.get("code"));
      const basic = "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
      if (!grant || req.headers.authorization !== basic || grant.redirect !== f.get("redirect_uri")
        || createHash("sha256").update(f.get("code_verifier") || "").digest("base64url") !== grant.challenge) return json(400, { error: "invalid_grant" });
      const { sub, ...claims } = PEOPLE[grant.who], t = fake.tamper, now = Math.floor(Date.now() / 1000);
      if (claims.phone_number) claims.phone_number_verified = true;
      const token = await new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setSubject(sub)
        .setIssuer(t.issuer || fake.issuer).setAudience(t.audience || clientId).setIssuedAt(now).setExpirationTime(now + (t.expired ? -600 : 3600)).sign(t.key ? other.privateKey : privateKey);
      return json(200, { access_token: "x", token_type: "Bearer", expires_in: 3600, id_token: token });
    }
    if (url.pathname.endsWith("/sendMessage")) {
      if (fake.refuseMessages) return json(403, { ok: false, description: "Forbidden" });
      fake.messages.push(JSON.parse(body)); return json(200, { ok: true });
    }
    json(404, {});
  });
  await new Promise(done => server.listen(port, "127.0.0.1", done));
  fake.issuer = `http://localhost:${server.address().port}`;
  fake.stop = () => { server.closeAllConnections(); return new Promise(done => server.close(done)); };
  return fake;
}
