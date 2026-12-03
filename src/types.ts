import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

// A type alias (not an interface) so it satisfies Record<string, unknown>
export type Props = {
  accessToken: string;
  userId: number;
};

export interface Env {
  POLAR_CLIENT_ID: string;
  POLAR_CLIENT_SECRET: string;
  OAUTH_KV: KVNamespace;
  MCP_OBJECT: DurableObjectNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
}
