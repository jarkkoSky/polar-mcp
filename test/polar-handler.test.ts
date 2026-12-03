import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePolarFetch } from "./helpers/fake-polar.mjs";

// The real library imports `cloudflare:workers`, which only exists in the
// Workers runtime. The handler only needs these three exports from it.
vi.mock("@cloudflare/workers-oauth-provider", () => {
  class AuthorizationError extends Error {
    constructor(public description: string, public redirectTo?: string) {
      super(description);
    }
  }
  class CimdFetchError extends Error {}
  return {
    AuthorizationError,
    CimdFetchError,
    authorizationErrorRedirect: (req: { redirectUri: string; state: string }, error: string) =>
      `${req.redirectUri}?error=${error}&state=${req.state}`,
  };
});

const { PolarHandler } = await import("../src/auth/polar-handler.js");
const { AuthorizationError, CimdFetchError } = await import("@cloudflare/workers-oauth-provider");

const ORIGIN = "https://mcp.example";
const clientRequest = { clientId: "c1", redirectUri: "https://client.example/cb", state: "client-state", scope: ["read"] };

function makeOAuth() {
  return {
    parseAuthRequest: vi.fn(async () => clientRequest),
    describeConsent: vi.fn(async () => ({
      clientName: "Test Client",
      clientDomain: "client.example",
      redirectHost: "client.example",
      redirectIsLoopback: false,
    })),
    beginConsent: vi.fn(async () => ({ handle: "consent-handle", headers: new Headers({ "X-Frame-Options": "DENY" }) })),
    denyConsent: vi.fn(async () => ({ headers: new Headers({ Location: "https://client.example/cb?error=access_denied" }) })),
    approveConsent: vi.fn(async () => ({ request: clientRequest, headers: new Headers({ "Set-Cookie": "a=1" }) })),
    beginUpstream: vi.fn(async (_req: unknown, opts: { headers: Headers }) => ({ state: "upstream-state", headers: opts.headers })),
    finishUpstream: vi.fn(async () => ({ request: clientRequest, headers: new Headers() })),
    completeAuthorization: vi.fn(async () => ({ redirectTo: "https://client.example/cb?code=mcp-code" })),
  };
}

let oauth: ReturnType<typeof makeOAuth>;
let fetchMock: ReturnType<typeof vi.fn>;
const env = () => ({ POLAR_CLIENT_ID: "polar-id", POLAR_CLIENT_SECRET: "polar-secret", OAUTH_PROVIDER: oauth });

const request = (path: string, init?: RequestInit) => PolarHandler.request(`${ORIGIN}${path}`, init, env());
const postForm = (fields: Record<string, string>) =>
  request("/authorize", { method: "POST", body: new URLSearchParams(fields) });

beforeEach(() => {
  oauth = makeOAuth();
  fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (input === "https://polarremote.com/v2/oauth2/token") {
      return Response.json({ access_token: "polar-token", token_type: "bearer", x_user_id: 777 });
    }
    return fakePolarFetch(input, init);
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /", () => {
  it("serves the landing page with the escaped origin", async () => {
    const res = await request("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(`${ORIGIN}/mcp`);
  });
});

describe("GET /authorize", () => {
  it("renders the consent page with the provider's security headers", async () => {
    const res = await request("/authorize?client_id=c1");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    const html = await res.text();
    expect(html).toContain("Test Client");
    expect(html).toContain(`value="consent-handle"`);
    expect(oauth.beginConsent).toHaveBeenCalledWith(clientRequest);
  });

  it("shows a local error, without redirecting, for invalid requests", async () => {
    oauth.parseAuthRequest.mockRejectedValueOnce(new AuthorizationError("Unknown client."));
    const res = await request("/authorize?client_id=bad");
    expect(res.status).toBe(400);
    expect(res.headers.get("Location")).toBeNull();
    expect(await res.text()).toContain("Unknown client.");
  });

  it("redirects to the client when the library validated the redirect URI", async () => {
    oauth.parseAuthRequest.mockRejectedValueOnce(new AuthorizationError("bad scope", "https://client.example/cb?error=invalid_scope"));
    const res = await request("/authorize");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://client.example/cb?error=invalid_scope");
  });

  it("does not leak details for client metadata fetch failures", async () => {
    oauth.parseAuthRequest.mockRejectedValueOnce(new CimdFetchError("secret internals"));
    const res = await request("/authorize");
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("This application could not be verified.");
  });

  it("returns a generic 500 for unexpected errors", async () => {
    oauth.parseAuthRequest.mockRejectedValueOnce(new Error("db exploded"));
    const res = await request("/authorize");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Internal error");
  });
});

describe("POST /authorize", () => {
  it("redirects to Polar with the upstream state when approved", async () => {
    const res = await postForm({ handle: "consent-handle", decision: "approve" });
    expect(res.status).toBe(302);
    expect(res.headers.get("Set-Cookie")).toBe("a=1");

    const location = new URL(res.headers.get("Location")!);
    expect(location.origin + location.pathname).toBe("https://flow.polar.com/oauth2/authorization");
    expect(location.searchParams.get("client_id")).toBe("polar-id");
    expect(location.searchParams.get("state")).toBe("upstream-state");
    expect(location.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/callback`);
    expect(oauth.approveConsent).toHaveBeenCalledWith(expect.any(Request), "consent-handle");
    expect(oauth.denyConsent).not.toHaveBeenCalled();
  });

  it.each([{ decision: "deny" }, {}])("denies consent for %o", async (fields) => {
    const res = await postForm({ handle: "consent-handle", ...fields });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://client.example/cb?error=access_denied");
    expect(oauth.denyConsent).toHaveBeenCalledWith(expect.any(Request), "consent-handle");
    expect(oauth.approveConsent).not.toHaveBeenCalled();
  });
});

describe("GET /callback", () => {
  it("exchanges the code, registers the user and completes authorization", async () => {
    const res = await request("/callback?code=polar-code&state=upstream-state");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://client.example/cb?code=mcp-code");

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe("https://polarremote.com/v2/oauth2/token");
    const body = new URLSearchParams(tokenInit.body);
    expect(body.get("code")).toBe("polar-code");
    expect(body.get("redirect_uri")).toBe(`${ORIGIN}/callback`);

    expect(fetchMock.mock.calls[1][0]).toBe("https://www.polaraccesslink.com/v3/users");

    expect(oauth.completeAuthorization).toHaveBeenCalledWith({
      request: clientRequest,
      userId: "777",
      metadata: { label: "Polar User 777" },
      scope: ["read"],
      props: { accessToken: "polar-token", userId: 777 },
    });
  });

  it("validates state before doing anything else", async () => {
    oauth.finishUpstream.mockRejectedValueOnce(new AuthorizationError("Invalid state."));
    const res = await request("/callback?code=polar-code&state=forged");
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(oauth.completeAuthorization).not.toHaveBeenCalled();
  });

  it("sends access_denied back to the client when the user declines at Polar", async () => {
    const res = await request("/callback?error=access_denied&state=upstream-state");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://client.example/cb?error=access_denied&state=client-state");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a callback without a code", async () => {
    const res = await request("/callback?state=upstream-state");
    expect(res.status).toBe(400);
    expect(oauth.completeAuthorization).not.toHaveBeenCalled();
  });

  it("fails without completing authorization when the token exchange fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("invalid_grant", { status: 400 }));
    const res = await request("/callback?code=bad&state=upstream-state");
    expect(res.status).toBe(500);
    expect(oauth.completeAuthorization).not.toHaveBeenCalled();
  });
});
