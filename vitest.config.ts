import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "cloudflare:workers": fileURLToPath(new URL("./test/helpers/cloudflare-workers-stub.ts", import.meta.url)),
    },
  },
  test: {
    // Let the alias above apply inside the OAuth library too.
    server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } },
  },
});
