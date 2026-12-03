# Polar MCP Server

An MCP (Model Context Protocol) server for the Polar AccessLink API. Connect your Polar fitness data to Claude AI - access workouts, sleep analysis, recovery metrics, heart rate data, and more.

This is a self-hosted fork of [NelsonNew/polar-mcp-server](https://github.com/NelsonNew/polar-mcp-server) with a hardened OAuth consent flow and updated dependencies. There is no shared public instance: deploy it to your own Cloudflare account (see [Self-Hosting](#self-hosting)) so your Polar token stays under your control.

## Features

### 25 Tools Available

| Category | Tools | Description |
|----------|-------|-------------|
| **Exercises** | `get_exercises`, `get_exercise` | Training data with HR, speed, zones |
| **Exercise Export** | `get_exercise_fit`, `get_exercise_tcx`, `get_exercise_gpx` | Export in FIT, TCX, GPX formats |
| **Sleep** | `get_sleep`, `get_sleep_range` | Sleep stages, score, duration |
| **Recovery** | `get_nightly_recharge`, `get_nightly_recharge_range` | ANS charge, HRV, breathing rate |
| **Activity** | `get_daily_activity`, `get_daily_activity_range`, `get_activity_samples`, `get_activity_samples_range` | Steps, calories, activity zones |
| **Heart Rate** | `get_continuous_heart_rate`, `get_continuous_heart_rate_range` | 24/7 heart rate monitoring |
| **Training Load** | `get_cardio_load`, `get_cardio_load_range`, `get_cardio_load_history` | TRIMP, acute/chronic load |
| **SleepWise** | `get_sleepwise_alertness`, `get_sleepwise_circadian_bedtime` | Alertness predictions, optimal bedtime |
| **Biosensing** | `get_body_temperature`, `get_skin_temperature`, `get_spo2` | Temperature, SpO2 data |
| **User** | `get_user_info`, `get_physical_info` | Profile, VO2max, resting HR |

### Supported Devices

- Polar Pacer / Pacer Pro
- Polar Vantage V2 / V3
- Polar Vantage M / M2
- Polar Grit X / Grit X Pro / Grit X2 Pro
- Polar Ignite / Ignite 2 / Ignite 3
- Polar Unite
- And more...

## Example Prompts

Once connected, ask Claude:

- "Show me my workouts from last week"
- "How was my sleep last night? Compare it to my weekly average"
- "Analyze my heart rate variability trends"
- "What's my current training load status?"
- "When should I go to bed tonight for optimal recovery?"
- "Export my last run as a GPX file"
- "How many steps did I take this month?"

## Self-Hosting

Want to run your own instance? Two deployment options available:

### Option 1: Cloudflare Workers (Recommended)

#### Prerequisites

- [Cloudflare](https://cloudflare.com) account
- [Polar AccessLink](https://admin.polaraccesslink.com/) API credentials

#### Setup

```bash
# Clone and install
git clone https://github.com/jarkkoSky/polar-mcp.git
cd polar-mcp
npm install

# Create KV namespace
npx wrangler kv namespace create OAUTH_KV
# Copy the ID to wrangler.toml

# Set secrets
npx wrangler secret put POLAR_CLIENT_ID
npx wrangler secret put POLAR_CLIENT_SECRET

# Deploy
npm run deploy
```

After deploying, add the callback URL to your Polar app:
```
https://YOUR-WORKER.workers.dev/callback
```

#### Automatic deploys

The `CI` GitHub Actions workflow deploys the worker on every push to `main`, after the tests pass. The deploy job always runs on `main` and fails until these secrets exist:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token created from the "Edit Cloudflare Workers" template
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID

The job runs in a GitHub environment named `production` (created on the first run). Recommended setup, under Settings → Environments → `production`:
- Add the two secrets there rather than as repository secrets, and limit the environment's deployment branches to `main`, so workflow runs on other branches can't read them.
- Optionally add required reviewers to approve each deploy. Waiting deploys don't hold up tests for later pushes.

Only one deploy runs at a time, and a deploy is skipped if its commit is no longer the latest on `main`, so re-running an old run can't roll production back. `POLAR_CLIENT_ID` and `POLAR_CLIENT_SECRET` stay in Cloudflare (set once with `wrangler secret put`); deploys don't change them.

### Option 2: Local (Claude Desktop)

```bash
# Clone and build
git clone https://github.com/jarkkoSky/polar-mcp.git
cd polar-mcp
npm install && npm run build

# Get access token
export POLAR_CLIENT_ID="your_client_id"
export POLAR_CLIENT_SECRET="your_client_secret"
npm run auth
```

Add to Claude Desktop config (`~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "polar": {
      "command": "node",
      "args": ["/path/to/polar-mcp-server/dist/index.js"],
      "env": {
        "POLAR_ACCESS_TOKEN": "your_access_token",
        "POLAR_USER_ID": "your_user_id"
      }
    }
  }
}
```

## API Reference

All tools use the [Polar AccessLink API v3](https://www.polar.com/accesslink-api/).

| Tool | Endpoint | Description |
|------|----------|-------------|
| `get_user_info` | `/users/{id}` | User profile |
| `get_physical_info` | `/users/physical-information` | VO2max, max HR, resting HR |
| `get_exercises` | `/exercises` | Last 30 days of workouts |
| `get_exercise` | `/exercises/{id}` | Single workout details |
| `get_exercise_fit/tcx/gpx` | `/exercises/{id}/fit\|tcx\|gpx` | Export formats |
| `get_sleep` | `/users/sleep` | Sleep data |
| `get_nightly_recharge` | `/users/nightly-recharge` | Recovery metrics |
| `get_daily_activity` | `/users/activities` | Daily activity |
| `get_continuous_heart_rate` | `/users/continuous-heart-rate` | 24/7 HR |
| `get_cardio_load` | `/users/cardio-load` | Training load |
| `get_sleepwise_alertness` | `/users/sleepwise/alertness` | Alertness predictions |
| `get_body_temperature` | `/users/biosensing/bodytemperature` | Body temp |
| `get_spo2` | `/users/biosensing/spo2` | Blood oxygen |

## Troubleshooting

| Error | Solution |
|-------|----------|
| "Polar API error (403)" | Re-authorize or check if data sync is complete |
| "Polar API error (404)" | Endpoint not available for your device/subscription |
| No exercise data | Sync your Polar device to Polar Flow app first |

## Privacy

- Your Polar password is never seen by the server; login happens at Polar
- Your Polar access token is stored encrypted in your own Cloudflare KV namespace by the Workers OAuth provider
- Each user gets their own isolated MCP session
- The server does not log or store fitness data; it is fetched from Polar per request

## Contributing

Contributions welcome! Please open an issue or PR.

### Running tests

```bash
npm test
npm run typecheck
```

Tests use [Vitest](https://vitest.dev) and never call the real Polar API: `test/helpers/fake-polar.mjs` stands in for it. They cover the API client, the OAuth consent/callback flow of the Worker, and both MCP servers (stdio and Worker). Each tool's expected Polar endpoint is listed once in `test/helpers/tool-cases.ts` and checked through `executePolarTool` and both servers.

Tools are defined once, in `src/polar-api.ts`: add the definition to `POLAR_TOOLS`, its request to `executePolarTool`, and a row to the test table. Both servers pick it up through `registerPolarTools`.

## License

MIT

## Links

- [Polar AccessLink API](https://www.polar.com/accesslink-api/)
- [Polar Developer Portal](https://admin.polaraccesslink.com/)
- [MCP Protocol](https://modelcontextprotocol.io/)
- [Cloudflare Workers](https://workers.cloudflare.com/)
