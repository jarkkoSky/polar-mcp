#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerPolarTools } from "./polar-api.js";

const server = new McpServer({
  name: "polar-accesslink",
  version: "1.0.0",
});

// Credentials are read per call so the server can start (and list its tools)
// before they are configured; tools then explain what is missing.
registerPolarTools(server, () => {
  const accessToken = process.env.POLAR_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error(
      "POLAR_ACCESS_TOKEN environment variable is required. " +
        "Please set it with your Polar AccessLink access token."
    );
  }
  return { accessToken, userId: process.env.POLAR_USER_ID };
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Polar AccessLink MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
