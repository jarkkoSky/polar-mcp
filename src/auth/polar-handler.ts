import { Hono } from "hono";
import {
  AuthorizationError,
  CimdFetchError,
  authorizationErrorRedirect,
} from "@cloudflare/workers-oauth-provider";
import type { Env } from "../types.js";
import { registerPolarUser } from "../polar-api.js";
import {
  approvalDialogHtml,
  escapeHtml,
  getUpstreamAuthorizeUrl,
  fetchPolarToken,
} from "./oauth-utils.js";

const app = new Hono<{ Bindings: Env }>();

// Landing page
app.get("/", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(landingPageHtml(origin));
});

// GET /authorize - Validate the OAuth request and show the consent page.
// beginConsent() binds the form handle to this browser with a __Host- cookie
// and returns headers that forbid framing and caching.
app.get("/authorize", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const authRequest = await oauth.parseAuthRequest(c.req.raw);
  const details = await oauth.describeConsent(authRequest);
  const consent = await oauth.beginConsent(authRequest);

  consent.headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(approvalDialogHtml(details, consent.handle), {
    headers: consent.headers,
  });
});

// POST /authorize - The user decided. Only an approval from the browser that
// was shown the consent page starts the redirect to Polar.
app.post("/authorize", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const form = await c.req.formData();
  const handle = String(form.get("handle") ?? "");

  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(c.req.raw, handle);
    return new Response(null, { status: 302, headers: denied.headers });
  }

  const approved = await oauth.approveConsent(c.req.raw, handle);

  // Creates the upstream `state`, stores the approved request server-side and
  // binds it to this browser, so the callback cannot be replayed elsewhere.
  const { state, headers } = await oauth.beginUpstream(approved.request, {
    headers: approved.headers,
  });

  const callbackUrl = `${new URL(c.req.url).origin}/callback`;
  headers.set("Location", getUpstreamAuthorizeUrl(c.env, callbackUrl, state));
  return new Response(null, { status: 302, headers });
});

// GET /callback - Exchange Polar code for token, complete OAuth authorization
app.get("/callback", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;

  // Throws unless `state` matches a pending request started in this browser
  const { request: original, headers } = await oauth.finishUpstream(c.req.raw);

  if (c.req.query("error")) {
    headers.set("Location", authorizationErrorRedirect(original, "access_denied"));
    return new Response(null, { status: 302, headers });
  }

  const code = c.req.query("code");
  if (!code) {
    return c.text("Missing code", 400);
  }

  // Exchange code for Polar access token
  const callbackUrl = `${new URL(c.req.url).origin}/callback`;
  const tokenData = await fetchPolarToken(code, callbackUrl, c.env);

  // Register user with Polar AccessLink (ignore if already registered)
  await registerPolarUser(tokenData.access_token, tokenData.x_user_id);

  const { redirectTo } = await oauth.completeAuthorization({
    request: original,
    userId: String(tokenData.x_user_id),
    metadata: {
      label: `Polar User ${tokenData.x_user_id}`,
    },
    scope: original.scope,
    props: {
      accessToken: tokenData.access_token,
      userId: tokenData.x_user_id,
    },
  });

  headers.set("Location", redirectTo);
  return new Response(null, { status: 302, headers });
});

// Authorization failures: redirect to the client only when the library has
// validated its redirect URI; otherwise render locally and never redirect.
app.onError((error, c) => {
  if (error instanceof AuthorizationError && error.redirectTo) {
    return c.redirect(error.redirectTo, 302);
  }
  if (error instanceof AuthorizationError) {
    return c.text(
      `${error.description} Please start the connection again from your MCP client.`,
      400
    );
  }
  if (error instanceof CimdFetchError) {
    return c.text("This application could not be verified.", 400);
  }
  console.error("Unhandled error in auth handler:", error instanceof Error ? error.message : error);
  return c.text("Internal error", 500);
});

function landingPageHtml(origin: string): string {
  const safeOrigin = escapeHtml(origin);
  return `<!DOCTYPE html>
<html>
<head>
  <title>Polar MCP Server</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; line-height: 1.6; background: #fafafa; }
    h1 { color: #d93636; margin-bottom: 8px; }
    .subtitle { color: #666; margin-top: 0; }
    .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin: 32px 0; }
    .feature { background: white; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .feature h3 { margin: 0 0 8px 0; color: #333; font-size: 16px; }
    .feature p { margin: 0; color: #666; font-size: 14px; }
    .steps { background: white; border-radius: 12px; padding: 24px; margin: 24px 0; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .steps h2 { margin-top: 0; }
    .steps ol { padding-left: 24px; }
    .steps li { margin: 12px 0; }
    code { background: #f1f5f9; padding: 2px 8px; border-radius: 4px; font-size: 14px; }
    .devices { color: #666; font-size: 14px; margin-top: 32px; }
  </style>
</head>
<body>
  <h1>Polar MCP Server</h1>
  <p class="subtitle">Connect your Polar fitness data to Claude AI</p>

  <div class="features">
    <div class="feature">
      <h3>Exercises</h3>
      <p>Training data with heart rate, speed, and zone analysis</p>
    </div>
    <div class="feature">
      <h3>Sleep</h3>
      <p>Sleep stages, sleep score, and quality metrics</p>
    </div>
    <div class="feature">
      <h3>Nightly Recharge</h3>
      <p>HRV, ANS charge, and recovery status</p>
    </div>
    <div class="feature">
      <h3>Daily Activity</h3>
      <p>Steps, calories, and activity goals</p>
    </div>
  </div>

  <div class="steps">
    <h2>How it works</h2>
    <ol>
      <li>In Claude, go to <strong>Settings → Integrations → Add MCP Server</strong></li>
      <li>Enter the URL: <code>${safeOrigin}/mcp</code></li>
      <li>Claude will open an authorization window — log in with your Polar account</li>
      <li>Start chatting about your fitness data!</li>
    </ol>
  </div>

  <p class="devices"><strong>Supported devices:</strong> Polar Pacer Pro, Vantage V2/V3, Grit X Pro, Ignite 3, and more.</p>
</body>
</html>`;
}

export const PolarHandler = app;
