/**
 * Polar MCP Server - Cloudflare Worker (Remote)
 *
 * Uses @cloudflare/workers-oauth-provider + McpAgent for native OAuth.
 * Users just add the /mcp URL to Claude and auth is handled automatically.
 */

/// <reference types="@cloudflare/workers-types" />

import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPolarTools } from "./polar-api.js";
import { PolarHandler } from "./auth/polar-handler.js";
import type { Env, Props } from "./types.js";

export { Env, Props };

export class MyMCP extends McpAgent<Env, Record<string, never>, Props> {
  server = new McpServer({
    name: "Polar AccessLink",
    version: "1.0.0",
  });

  async init() {
    if (!this.props) {
      throw new Error("MCP session started without an authenticated Polar user");
    }
    const { accessToken, userId } = this.props;
    registerPolarTools(this.server, () => ({ accessToken, userId }));
  }
}

// Every token is bound to one canonical resource URL: <origin>/mcp. The origin
// is taken from the hostname Cloudflare routed the request to, so the same
// code works on workers.dev, a custom domain and `wrangler dev` without
// hard-coding a URL. Providers are cached per origin for the isolate lifetime.
const providers = new Map<string, OAuthProvider<Env>>();

function providerFor(request: Request): OAuthProvider<Env> {
  const origin = new URL(request.url).origin;
  let provider = providers.get(origin);
  if (!provider) {
    provider = new OAuthProvider<Env>({
      apiRoute: "/mcp",
      apiHandler: MyMCP.serve("/mcp") as any,
      defaultHandler: PolarHandler as any,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/token",
      clientRegistrationEndpoint: "/register",
      resourceMetadata: { resource: `${origin}/mcp` },
    });
    providers.set(origin, provider);
  }
  return provider;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return providerFor(request).fetch(request, env, ctx);
  },
};
