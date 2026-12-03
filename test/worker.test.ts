import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { fakePolarFetch, PHYSICAL_INFO } from "./helpers/fake-polar.mjs";
import { ALL_TOOLS, TOOL_CASES, USER_ID } from "./helpers/tool-cases.js";

// `agents/mcp` and the OAuth provider need the Workers runtime. Replace them
// with minimal stand-ins so MyMCP's tool registration can run in Node.
vi.mock("agents/mcp", () => ({
  McpAgent: class {
    props?: unknown;
    static serve() {
      return {};
    }
  },
}));
vi.mock("@cloudflare/workers-oauth-provider", () => ({
  default: class {},
  AuthorizationError: class extends Error {},
  CimdFetchError: class extends Error {},
  authorizationErrorRedirect: () => "",
}));

const { MyMCP } = await import("../src/worker.js");

const TOKEN = "worker-token";
let client: Client;
const fetchMock = vi.fn(fakePolarFetch);

beforeAll(async () => {
  vi.stubGlobal("fetch", fetchMock);
  const agent = new MyMCP() as InstanceType<typeof MyMCP> & { props: unknown };
  agent.props = { accessToken: TOKEN, userId: USER_ID };
  await agent.init();

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await agent.server.connect(serverTransport);
  client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientTransport);
});
afterEach(() => fetchMock.mockClear());
afterAll(async () => {
  await client.close();
  vi.unstubAllGlobals();
});

const call = async (name: string, args: Record<string, unknown>) =>
  (await client.callTool({ name, arguments: args })) as { content: Array<{ text: string }>; isError?: boolean };

describe("worker MCP server", () => {
  it("refuses to start without an authenticated user", async () => {
    await expect(new MyMCP().init()).rejects.toThrow("without an authenticated Polar user");
  });

  it("exposes every Polar tool", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(ALL_TOOLS);
  });

  it.each(TOOL_CASES)("$tool $args -> $path", async ({ tool, args, path }) => {
    const result = await call(tool, args);
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toEqual({ method: "GET", path, auth: `Bearer ${TOKEN}` });
  });

  it("get_physical_info returns the physical information from the transaction", async () => {
    const result = await call("get_physical_info", {});
    expect(JSON.parse(result.content[0].text)).toEqual(PHYSICAL_INFO);
    expect(fetchMock.mock.calls.at(-1)?.[1]?.method).toBe("PUT");
  });

  it("reports Polar API errors as tool errors", async () => {
    fetchMock.mockResolvedValueOnce(new Response("expired token", { status: 401 }));
    const result = await call("get_sleep", {});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Polar API error (401): expired token");
  });

  it("validates arguments before calling Polar", async () => {
    const result = await call("get_cardio_load_history", { period_type: "weeks", count: 3 });
    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
