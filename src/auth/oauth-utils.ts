import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../types.js";
import { POLAR_AUTH_URL, POLAR_TOKEN_URL } from "../polar-api.js";

/**
 * Consent page. Everything in `details` except the redirect host originates
 * from the client's own registration, so all of it is escaped.
 */
export function approvalDialogHtml(details: ConsentDescription, handle: string): string {
  const name = escapeHtml(details.clientName);
  const publisher = details.clientDomain
    ? `Published by <strong>${escapeHtml(details.clientDomain)}</strong>.`
    : "This application registered itself; its name is not verified.";
  const loopbackWarning = details.redirectIsLoopback
    ? `<p class="warn"><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Authorize - Polar MCP Server</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 500px; margin: 0 auto; padding: 40px 20px; line-height: 1.6; background: #fafafa; }
    .card { background: white; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    h1 { color: #d93636; margin: 0 0 8px 0; font-size: 24px; }
    .subtitle { color: #666; margin: 0 0 24px 0; }
    .info { background: #f8f9fa; border-radius: 8px; padding: 16px; margin: 16px 0; font-size: 14px; }
    .info dt { font-weight: 600; color: #333; }
    .info dd { margin: 0 0 8px 0; color: #666; overflow-wrap: anywhere; }
    .warn { background: #fff4e5; border-radius: 8px; padding: 12px 16px; font-size: 14px; }
    .btn { display: inline-block; background: #d93636; color: white; padding: 12px 24px; border: none; border-radius: 8px; font-weight: 600; font-size: 16px; cursor: pointer; transition: background 0.2s; }
    .btn:hover { background: #b82e2e; }
    .btn.secondary { background: #e5e7eb; color: #333; }
    .btn.secondary:hover { background: #d1d5db; }
    .actions { margin-top: 24px; display: flex; gap: 12px; flex-wrap: wrap; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Polar MCP Server</h1>
    <p class="subtitle">An application wants to access your Polar fitness data</p>

    <dl class="info">
      <dt>Application</dt>
      <dd>${name}<br>${publisher}</dd>
      <dt>Access will be sent to</dt>
      <dd>${escapeHtml(details.redirectHost)}</dd>
    </dl>

    ${loopbackWarning}

    <p>This will allow the application to read your Polar fitness data including exercises, sleep, heart rate, and recovery metrics.</p>

    <form method="POST" action="/authorize">
      <input type="hidden" name="handle" value="${escapeHtml(handle)}" />
      <div class="actions">
        <button type="submit" name="decision" value="approve" class="btn">Authorize with Polar</button>
        <button type="submit" name="decision" value="deny" class="btn secondary">Deny</button>
      </div>
    </form>
  </div>
</body>
</html>`;
}

export function getUpstreamAuthorizeUrl(env: Env, callbackUrl: string, state: string): string {
  const url = new URL(POLAR_AUTH_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", env.POLAR_CLIENT_ID);
  url.searchParams.set("redirect_uri", callbackUrl);
  url.searchParams.set("state", state);
  return url.toString();
}

export async function fetchPolarToken(
  code: string,
  redirectUri: string,
  env: Env
): Promise<{ access_token: string; x_user_id: number }> {
  const credentials = btoa(`${env.POLAR_CLIENT_ID}:${env.POLAR_CLIENT_SECRET}`);

  const response = await fetch(POLAR_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${credentials}`,
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }).toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Polar token exchange failed (${response.status}): ${errorText}`);
  }

  return response.json() as Promise<{ access_token: string; x_user_id: number }>;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
