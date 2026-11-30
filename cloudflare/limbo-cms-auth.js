// LIMBO CMS — GitHub OAuth proxy (Cloudflare Worker) for Sveltia/Decap CMS.
//
// Secrets (Worker → Settings → Variables):
//   GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET   (required)
//   ALLOWED_ORIGINS  (optional, comma separated, e.g. "https://www.limbocornici.it")
//   GITHUB_SCOPE     (optional, default "public_repo"; use "repo" only if the repository becomes private)
//
// GitHub OAuth App callback URL: https://<worker-host>/callback
//
// Security: the access token is only ever handed to a window whose origin is in the
// allowlist. The popup protocol is the standard Decap one:
//   popup  -> opener : "authorizing:github"
//   opener -> popup  : "authorizing:github"            (tells the popup the opener's origin)
//   popup  -> opener : "authorization:github:success:{token}"  (targeted at that exact origin)

const DEFAULT_ORIGINS = ["https://limbo-website.pages.dev"];
const PAGES_PREVIEW_SUFFIX = ".limbo-website.pages.dev"; // Cloudflare Pages branch/preview deploys
const GITHUB_AUTHORIZE = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN = "https://github.com/login/oauth/access_token";

function allowedOrigins(env) {
  const extra = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...extra]);
}

function isAllowedOrigin(origin, env) {
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:" || u.origin !== origin) return false;
    return allowedOrigins(env).has(origin) || u.hostname.endsWith(PAGES_PREVIEW_SUFFIX);
  } catch {
    return false;
  }
}

function html(body, status = 200, extraHeaders = {}) {
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>LIMBO CMS</title></head><body style="font-family:Arial,sans-serif;padding:40px">${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", ...extraHeaders } }
  );
}

function randomState() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

const clearCookie = "limbo_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });

    if (url.pathname === "/auth") {
      if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
        return new Response("OAuth secrets are not configured.", { status: 503 });
      }
      const state = randomState();
      const redirect = new URL(GITHUB_AUTHORIZE);
      redirect.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
      redirect.searchParams.set("redirect_uri", new URL("/callback", url.origin).toString());
      redirect.searchParams.set("scope", env.GITHUB_SCOPE || "public_repo");
      redirect.searchParams.set("state", state);
      return new Response(null, {
        status: 302,
        headers: {
          "location": redirect.toString(),
          "set-cookie": `limbo_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,
          "cache-control": "no-store"
        }
      });
    }

    if (url.pathname === "/callback") {
      const code = url.searchParams.get("code");
      const returnedState = url.searchParams.get("state");
      const match = (request.headers.get("cookie") || "").match(/(?:^|;\s*)limbo_oauth_state=([a-f0-9]+)/);
      const savedState = match?.[1];
      if (!code || !returnedState || !savedState || returnedState !== savedState) {
        return html("<h2>Autenticazione non valida</h2><p>Chiudi questa finestra e riprova dal CMS.</p>", 400, { "set-cookie": clearCookie });
      }

      const tokenResponse = await fetch(GITHUB_TOKEN, {
        method: "POST",
        headers: { "accept": "application/json", "content-type": "application/json", "user-agent": "LIMBO-CMS-Auth" },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: new URL("/callback", url.origin).toString()
        })
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.access_token) {
        return html("<h2>Accesso GitHub non riuscito</h2><p>Chiudi questa finestra e riprova.</p>", 502, { "set-cookie": clearCookie });
      }

      const allowed = [...allowedOrigins(env)];
      const tokenMessage = "authorization:github:success:" + JSON.stringify({ token: tokenData.access_token, provider: "github" });
      // JSON.stringify + "<" escaping keeps the inline script safe from injection.
      const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
      return html(`<p id="m">Accesso completato. Attendo il CMS…</p><script>
(function () {
  var allowed = ${js(allowed)};
  var suffix = ${js(PAGES_PREVIEW_SUFFIX)};
  var msg = ${js(tokenMessage)};
  function ok(origin) {
    try { var u = new URL(origin); return u.protocol === "https:" && u.origin === origin && (allowed.indexOf(origin) !== -1 || u.hostname.slice(-suffix.length) === suffix); }
    catch (e) { return false; }
  }
  if (!window.opener) { document.getElementById("m").textContent = "Accesso completato. Chiudi questa finestra e torna al CMS."; return; }
  function receive(event) {
    if (event.source !== window.opener) return;
    if (typeof event.data !== "string" || event.data.indexOf("authorizing:github") !== 0) return;
    if (!ok(event.origin)) { document.getElementById("m").textContent = "Origine non autorizzata."; return; }
    window.removeEventListener("message", receive);
    window.opener.postMessage(msg, event.origin);
    setTimeout(function () { window.close(); }, 150);
  }
  window.addEventListener("message", receive);
  // This handshake message carries no secret, so "*" is safe here.
  window.opener.postMessage("authorizing:github", "*");
})();
</script>`, 200, { "set-cookie": clearCookie });
    }

    return new Response("LIMBO CMS OAuth service", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
};
