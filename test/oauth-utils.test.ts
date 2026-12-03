import { afterEach, describe, expect, it, vi } from "vitest";
import { approvalDialogHtml, escapeHtml, fetchPolarToken, getUpstreamAuthorizeUrl } from "../src/auth/oauth-utils.js";
import type { Env } from "../src/types.js";

const env = { POLAR_CLIENT_ID: "client-id", POLAR_CLIENT_SECRET: "client-secret" } as Env;
const XSS = `<script>alert("x")</script>`;

afterEach(() => vi.unstubAllGlobals());

describe("escapeHtml", () => {
  it("escapes all HTML-significant characters", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#039;y&#039;&gt;&amp;&lt;/a&gt;"
    );
  });

  it("escapes & first so entities are not double-decoded", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });
});

describe("approvalDialogHtml", () => {
  const details = {
    clientName: "My Client",
    clientDomain: "client.example",
    redirectHost: "client.example",
    redirectIsLoopback: false,
  } as Parameters<typeof approvalDialogHtml>[0];

  it("escapes every client-controlled value", () => {
    const html = approvalDialogHtml(
      { ...details, clientName: XSS, clientDomain: XSS, redirectHost: XSS },
      `"><img src=x onerror=alert(1)>`
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
  });

  it("puts the consent handle in the form", () => {
    expect(approvalDialogHtml(details, "handle-123")).toContain(`name="handle" value="handle-123"`);
  });

  it("names the verified publisher when there is a client domain", () => {
    const html = approvalDialogHtml(details, "h");
    expect(html).toContain("Published by <strong>client.example</strong>");
    expect(html).not.toContain("not verified");
  });

  it("warns that unverified clients are self-registered", () => {
    expect(approvalDialogHtml({ ...details, clientDomain: undefined }, "h")).toContain("its name is not verified");
  });

  it("warns about loopback redirects only when relevant", () => {
    expect(approvalDialogHtml(details, "h")).not.toContain(`class="warn"`);
    expect(approvalDialogHtml({ ...details, redirectIsLoopback: true }, "h")).toContain(`class="warn"`);
  });
});

describe("getUpstreamAuthorizeUrl", () => {
  it("builds the Polar authorization URL", () => {
    const url = new URL(getUpstreamAuthorizeUrl(env, "https://mcp.example/callback", "st&ate"));
    expect(url.origin + url.pathname).toBe("https://flow.polar.com/oauth2/authorization");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "client-id",
      redirect_uri: "https://mcp.example/callback",
      state: "st&ate",
    });
  });
});

describe("fetchPolarToken", () => {
  it("exchanges the code using the worker's client credentials", async () => {
    const fetchMock = vi.fn(async () => Response.json({ access_token: "tok", x_user_id: 5 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPolarToken("code", "https://mcp.example/callback", env)).resolves.toEqual({
      access_token: "tok",
      x_user_id: 5,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe("https://polarremote.com/v2/oauth2/token");
    expect(init.headers.Authorization).toBe(`Basic ${btoa("client-id:client-secret")}`);
    expect(new URLSearchParams(init.body as string).get("redirect_uri")).toBe("https://mcp.example/callback");
  });

  it("throws on a failed exchange", async () => {
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 401 }));
    await expect(fetchPolarToken("code", "x", env)).rejects.toThrow("Polar token exchange failed (401): nope");
  });
});
