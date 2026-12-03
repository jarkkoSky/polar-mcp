import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { EXPORTS, fakePolarFetch, PHYSICAL_INFO } from "./helpers/fake-polar.mjs";
import { ALL_TOOLS, TOOL_ARGS, TOOL_CASES, USER_ID, describeToolArgs } from "./helpers/tool-cases.js";

// `agents/mcp` needs the Workers runtime (Durable Objects). Replace McpAgent
// with a bare base class so MyMCP's tool registration can run in Node.
vi.mock("agents/mcp", () => ({
  McpAgent: class {
    props?: unknown;
    static serve() {
      return {};
    }
  },
}));

const { MyMCP } = await import("../src/worker.js");
type Agent = InstanceType<typeof MyMCP> & { props?: { accessToken: string; userId: number } };
// The mocked McpAgent takes no constructor arguments (the real one needs ctx and env).
const newAgent = () => new (MyMCP as unknown as new () => Agent)();

const TOKEN = "worker-token";
let client: Client;
const fetchMock = vi.fn(fakePolarFetch);

beforeAll(async () => {
  vi.stubGlobal("fetch", fetchMock);
  const agent = newAgent();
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
    await expect(newAgent().init()).rejects.toThrow("without an authenticated Polar user");
  });

  it("exposes every Polar tool", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(ALL_TOOLS);
  });

  it("advertises each tool's arguments with the right types and required flags", async () => {
    const { tools } = await client.listTools();
    expect(describeToolArgs(tools)).toEqual(TOOL_ARGS);
  });

  it.each(TOOL_CASES)("$tool $args -> $path", async ({ tool, args, path }) => {
    const result = await call(tool, args);
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toEqual({ method: "GET", path, auth: `Bearer ${TOKEN}` });
  });

  it("exercise exports reach the client as XML text and a base64 FIT resource", async () => {
    for (const format of ["gpx", "tcx"] as const) {
      const xml = await call(`get_exercise_${format}`, { exerciseId: "abc" });
      expect(xml.content).toEqual([{ type: "text", text: EXPORTS[format].body }]);
    }

    const fit = await call("get_exercise_fit", { exerciseId: "abc" });
    expect(fit.content[1]).toEqual({
      type: "resource",
      resource: { uri: "polar://exercises/abc/fit", mimeType: "application/vnd.ant.fit", blob: Buffer.from(EXPORTS.fit.body).toString("base64") },
    });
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
