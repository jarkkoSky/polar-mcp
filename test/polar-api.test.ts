import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  POLAR_TOOLS,
  POLAR_TOKEN_URL,
  executePolarTool,
  exchangeCodeForToken,
  polarApiDownload,
  polarApiRequest,
  registerPolarUser,
} from "../src/polar-api.js";
import { EMPTY_EXERCISE_ID, EXPORTS, fakePolarFetch, PHYSICAL_INFO } from "./helpers/fake-polar.mjs";
import { ALL_TOOLS, TOOL_CASES, USER_ID, textOf } from "./helpers/tool-cases.js";

const TOKEN = "test-token";
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(fakePolarFetch);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const parse = (r: { content: unknown }) => JSON.parse(textOf(r));

describe("polarApiRequest", () => {
  it("sends the bearer token and parses JSON", async () => {
    const result = await polarApiRequest("/exercises", TOKEN);
    expect(result).toEqual({ method: "GET", path: "/exercises", auth: `Bearer ${TOKEN}` });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://www.polaraccesslink.com/v3/exercises",
      expect.objectContaining({ headers: expect.objectContaining({ Accept: "application/json" }) })
    );
  });

  it("returns null for empty bodies (e.g. 204 No Content)", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(polarApiRequest("/users/sleep", TOKEN)).resolves.toBeNull();
  });

  it("throws with status and body on HTTP errors", async () => {
    await expect(polarApiRequest("/fail", TOKEN)).rejects.toThrow("Polar API error (500): boom");
  });

  it("falls back to statusText when the error body is empty", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401, statusText: "Unauthorized" }));
    await expect(polarApiRequest("/x", TOKEN)).rejects.toThrow("Polar API error (401): Unauthorized");
  });

  it("passes method and extra headers through", async () => {
    await polarApiRequest("/x", TOKEN, { method: "POST", headers: { "X-Test": "1" } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}`, "X-Test": "1" });
  });
});

describe("exchangeCodeForToken", () => {
  it("posts the code with HTTP Basic client credentials", async () => {
    const token = { access_token: "a", token_type: "bearer", x_user_id: 1 };
    fetchMock.mockResolvedValueOnce(Response.json(token));

    await expect(exchangeCodeForToken("the-code", "id", "secret", "http://localhost/cb")).resolves.toEqual(token);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(POLAR_TOKEN_URL);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(`Basic ${btoa("id:secret")}`);
    expect(Object.fromEntries(new URLSearchParams(init.body))).toEqual({
      grant_type: "authorization_code",
      code: "the-code",
      redirect_uri: "http://localhost/cb",
    });
  });

  it("throws when Polar rejects the code", async () => {
    fetchMock.mockResolvedValueOnce(new Response("invalid_grant", { status: 400 }));
    await expect(exchangeCodeForToken("bad", "id", "secret", "x")).rejects.toThrow("Token exchange failed: 400 invalid_grant");
  });
});

describe("registerPolarUser", () => {
  it.each([
    [200, true],
    [409, true], // already registered
    [403, false],
  ])("returns the right result for HTTP %i", async (status, expected) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    await expect(registerPolarUser(TOKEN, 7)).resolves.toBe(expected);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://www.polaraccesslink.com/v3/users");
    expect(JSON.parse(init.body)).toEqual({ "member-id": "mcp_user_7" });
  });
});

describe("POLAR_TOOLS", () => {
  it("defines every tool, keyed by its own name", () => {
    expect(Object.keys(POLAR_TOOLS).sort()).toEqual(ALL_TOOLS);
    for (const [key, def] of Object.entries(POLAR_TOOLS)) expect(def.name).toBe(key);
  });
});

describe("executePolarTool", () => {
  it.each(TOOL_CASES)("$tool $args -> $path", async ({ tool, args, path }) => {
    const result = await executePolarTool(tool, args, TOKEN, USER_ID);
    expect(result.isError).toBeUndefined();
    expect(parse(result)).toEqual({ method: "GET", path, auth: `Bearer ${TOKEN}` });
  });

  it("get_physical_info runs the full transaction flow and commits it", async () => {
    const result = await executePolarTool("get_physical_info", {}, TOKEN, USER_ID);
    expect(parse(result)).toEqual(PHYSICAL_INFO);

    const calls = fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${new URL(url).pathname}`);
    const tx = `/v3/users/${USER_ID}/physical-information-transactions`;
    expect(calls).toEqual([`POST ${tx}`, `GET ${tx}/42`, `GET ${tx}/42/physical-informations/7`, `PUT ${tx}/42`]);
  });

  it("get_physical_info reports when there is no new data", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await executePolarTool("get_physical_info", {}, TOKEN, USER_ID);
    expect(parse(result)).toEqual({ message: "No new physical information available." });
  });

  it("get_physical_info commits an empty transaction", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ "transaction-id": 9 }))
      .mockResolvedValueOnce(Response.json({ "physical-informations": [] }));
    const result = await executePolarTool("get_physical_info", {}, TOKEN, USER_ID);
    expect(parse(result)).toEqual({ message: "No physical information resources found." });
    expect(fetchMock.mock.calls[2][1].method).toBe("PUT");
  });

  it.each(["get_user_info", "get_physical_info"])("%s requires a user id", async (tool) => {
    const result = await executePolarTool(tool, {}, TOKEN);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/User ID is required/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("turns API errors into an isError result instead of throwing", async () => {
    fetchMock.mockResolvedValueOnce(new Response("rate limited", { status: 429 }));
    const result = await executePolarTool("get_sleep", {}, TOKEN);
    expect(result).toEqual({
      content: [{ type: "text", text: "Error: Polar API error (429): rate limited" }],
      isError: true,
    });
  });

  it("rejects unknown tools", async () => {
    const result = await executePolarTool("nope", {}, TOKEN);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe("Error: Unknown tool: nope");
  });
});

describe("polarApiDownload", () => {
  it("asks for the given media type and returns the raw bytes", async () => {
    const bytes = await polarApiDownload("/exercises/abc/fit", TOKEN, EXPORTS.fit.mimeType);
    expect(bytes).toEqual(EXPORTS.fit.body);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toEqual({ Authorization: `Bearer ${TOKEN}`, Accept: EXPORTS.fit.mimeType });
  });

  it("returns null when Polar has no file", async () => {
    await expect(polarApiDownload(`/exercises/${EMPTY_EXERCISE_ID}/gpx`, TOKEN, EXPORTS.gpx.mimeType)).resolves.toBeNull();
  });

  it("throws on HTTP errors, e.g. the wrong media type", async () => {
    await expect(polarApiDownload("/exercises/abc/tcx", TOKEN, "application/json")).rejects.toThrow("Polar API error (406)");
  });
});

describe("exercise exports", () => {
  it.each(["tcx", "gpx"] as const)("get_exercise_%s returns the XML document as text", async (format) => {
    const result = await executePolarTool(`get_exercise_${format}`, { exerciseId: "abc" }, TOKEN);
    expect(result.isError).toBeUndefined();
    expect(result.content).toEqual([{ type: "text", text: EXPORTS[format].body }]);
  });

  it("get_exercise_fit returns the binary file as a base64 resource", async () => {
    const result = await executePolarTool("get_exercise_fit", { exerciseId: "abc" }, TOKEN);
    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toBe("FIT file for exercise abc (10 bytes), attached as a base64 resource.");
    expect(result.content[1]).toEqual({
      type: "resource",
      resource: {
        uri: "polar://exercises/abc/fit",
        mimeType: "application/octet-stream",
        blob: Buffer.from(EXPORTS.fit.body).toString("base64"),
      },
    });
  });

  it("encodes large FIT files correctly", async () => {
    const big = new Uint8Array(200_000).map((_, i) => (i * 31) % 256);
    fetchMock.mockResolvedValueOnce(new Response(big));
    const result = await executePolarTool("get_exercise_fit", { exerciseId: "abc" }, TOKEN);
    const resource = (result.content[1] as { resource: { blob: string } }).resource;
    expect(Buffer.from(resource.blob, "base64")).toEqual(Buffer.from(big));
  });

  it.each(["fit", "tcx", "gpx"] as const)("get_exercise_%s explains when there is no file", async (format) => {
    const result = await executePolarTool(`get_exercise_${format}`, { exerciseId: EMPTY_EXERCISE_ID }, TOKEN);
    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toBe(`No ${format.toUpperCase()} data is available for exercise ${EMPTY_EXERCISE_ID}.`);
  });

  it("reports a missing exercise as an error", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Not found", { status: 404 }));
    const result = await executePolarTool("get_exercise_gpx", { exerciseId: "gone" }, TOKEN);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe("Error: Polar API error (404): Not found");
  });
});
