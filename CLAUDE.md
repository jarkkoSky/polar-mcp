# Polar MCP Server

MCP server for the Polar AccessLink API, in two flavours that share their tools:
- `src/index.ts`: local stdio server (credentials from `POLAR_ACCESS_TOKEN` / `POLAR_USER_ID`)
- `src/worker.ts`: Cloudflare Worker with OAuth (`src/auth/`)
- `src/polar-api.ts`: tool definitions (`POLAR_TOOLS`), `executePolarTool`, `registerPolarTools`

## Commands
- `npm test`: Vitest suite (uses a fake Polar API in `test/helpers/fake-polar.mjs`)
- `npm run typecheck`: worker + tests
- `npm run build`: stdio server

To add or change a tool, update `POLAR_TOOLS` and `executePolarTool`, plus the tables in `test/helpers/tool-cases.ts`.

## Working conventions
- Always review code with a separate subagent, never only yourself. Give it the diff/PR and what to check, not your own conclusions.
