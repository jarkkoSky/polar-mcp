import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { EXPORTS, PHYSICAL_INFO } from "./helpers/fake-polar.mjs";
import { ALL_TOOLS, TOOL_ARGS, TOOL_CASES, USER_ID, describeToolArgs } from "./helpers/tool-cases.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const TOKEN = "stdio-token";

/** Starts the real stdio server with fetch replaced by the fake Polar API. */
async function startServer(env: Record<string, string>) {
  const baseEnv = Object.fromEntries(
    Object.entries(process.env).filter(([k, v]) => v !== undefined && !k.startsWith("POLAR_"))
  ) as Record<string, string>;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", "--import", "./test/helpers/fake-polar.mjs", "src/index.ts"],
    cwd: root,
    env: { ...baseEnv, FAKE_POLAR_PRELOAD: "1", ...env },
    stderr: "ignore",
  });
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

type Result = { content: Array<{ text: string }>; isError?: boolean };

describe("stdio MCP server", () => {
  let client: Client;
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args })) as Result;

  beforeAll(async () => {
    client = await startServer({ POLAR_ACCESS_TOKEN: TOKEN, POLAR_USER_ID: String(USER_ID) });
  }, 30_000);
  afterAll(() => client?.close());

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
    expect(JSON.parse((await call("get_physical_info")).content[0].text)).toEqual(PHYSICAL_INFO);
  });
});

describe("stdio MCP server with missing configuration", () => {
  let noToken: Client;
  let noUserId: Client;
  beforeAll(async () => {
    [noToken, noUserId] = await Promise.all([startServer({}), startServer({ POLAR_ACCESS_TOKEN: TOKEN })]);
  }, 30_000);
  afterAll(async () => {
    await noToken?.close();
    await noUserId?.close();
  });

  it("still starts, and explains that the access token is missing", async () => {
    expect((await noToken.listTools()).tools).toHaveLength(ALL_TOOLS.length);
    const result = (await noToken.callTool({ name: "get_sleep", arguments: {} })) as Result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("POLAR_ACCESS_TOKEN environment variable is required");
  });

  it("explains that the user ID is missing for tools that need it", async () => {
    const result = (await noUserId.callTool({ name: "get_user_info", arguments: {} })) as Result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Set the POLAR_USER_ID environment variable");

    const unaffected = (await noUserId.callTool({ name: "get_sleep", arguments: {} })) as Result;
    expect(unaffected.isError).toBeFalsy();
  });
});
