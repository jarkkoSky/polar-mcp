/**
 * The Polar endpoint each tool is expected to call, for given arguments.
 * Checked through executePolarTool directly and through both MCP servers, so
 * the servers' wiring (schemas, credentials) is covered as well as routing.
 */
export interface ToolCase {
  tool: string;
  args: Record<string, unknown>;
  path: string;
}

export const USER_ID = 12345;

export const TOOL_CASES: ToolCase[] = [
  { tool: "get_user_info", args: {}, path: `/users/${USER_ID}` },
  { tool: "get_exercises", args: {}, path: "/exercises" },
  { tool: "get_exercises", args: { samples: true, zones: true }, path: "/exercises?samples=true&zones=true" },
  { tool: "get_exercises", args: { samples: false, zones: true }, path: "/exercises?zones=true" },
  { tool: "get_exercise", args: { exerciseId: "abc" }, path: "/exercises/abc" },
  { tool: "get_exercise", args: { exerciseId: "abc", samples: true }, path: "/exercises/abc?samples=true" },
  { tool: "get_nightly_recharge", args: {}, path: "/users/nightly-recharge" },
  { tool: "get_nightly_recharge", args: { date: "2026-11-30" }, path: "/users/nightly-recharge/2026-11-30" },
  { tool: "get_nightly_recharge_range", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/nightly-recharge?from=2026-11-01&to=2026-11-07" },
  { tool: "get_sleep", args: {}, path: "/users/sleep" },
  { tool: "get_sleep", args: { date: "2026-11-30" }, path: "/users/sleep/2026-11-30" },
  { tool: "get_sleep_range", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/sleep?from=2026-11-01&to=2026-11-07" },
  { tool: "get_daily_activity", args: {}, path: "/users/activities" },
  { tool: "get_daily_activity", args: { date: "2026-11-30" }, path: "/users/activities/2026-11-30" },
  { tool: "get_daily_activity_range", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/activities?from=2026-11-01&to=2026-11-07" },
  { tool: "get_activity_samples", args: {}, path: "/users/activities/samples" },
  { tool: "get_activity_samples", args: { date: "2026-11-30" }, path: "/users/activities/samples/2026-11-30" },
  { tool: "get_activity_samples_range", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/activities/samples?from=2026-11-01&to=2026-11-07" },
  { tool: "get_continuous_heart_rate", args: { date: "2026-11-30" }, path: "/users/continuous-heart-rate/2026-11-30" },
  { tool: "get_continuous_heart_rate_range", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/continuous-heart-rate?from=2026-11-01&to=2026-11-07" },
  { tool: "get_cardio_load", args: {}, path: "/users/cardio-load" },
  { tool: "get_cardio_load", args: { date: "2026-11-30" }, path: "/users/cardio-load/2026-11-30" },
  { tool: "get_cardio_load_range", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/cardio-load/date?from=2026-11-01&to=2026-11-07" },
  { tool: "get_cardio_load_history", args: { period_type: "days", count: 14 }, path: "/users/cardio-load/period/days/14" },
  { tool: "get_sleepwise_alertness", args: {}, path: "/users/sleepwise/alertness" },
  { tool: "get_sleepwise_alertness", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/sleepwise/alertness/date?from=2026-11-01&to=2026-11-07" },
  { tool: "get_sleepwise_circadian_bedtime", args: {}, path: "/users/sleepwise/circadian-bedtime" },
  { tool: "get_sleepwise_circadian_bedtime", args: { from: "2026-11-01" }, path: "/users/sleepwise/circadian-bedtime/date?from=2026-11-01" },
  { tool: "get_body_temperature", args: {}, path: "/users/biosensing/bodytemperature" },
  { tool: "get_body_temperature", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/biosensing/bodytemperature?from=2026-11-01&to=2026-11-07" },
  { tool: "get_skin_temperature", args: { to: "2026-11-07" }, path: "/users/biosensing/skintemperature?to=2026-11-07" },
  { tool: "get_spo2", args: {}, path: "/users/biosensing/spo2" },
  { tool: "get_spo2", args: { from: "2026-11-01", to: "2026-11-07" }, path: "/users/biosensing/spo2?from=2026-11-01&to=2026-11-07" },
];

/** Tools that return files rather than JSON; tested separately. */
export const EXPORT_TOOLS = ["get_exercise_fit", "get_exercise_tcx", "get_exercise_gpx"] as const;

/** Every tool the servers are expected to expose. */
export const ALL_TOOLS = [...new Set([...TOOL_CASES.map((c) => c.tool), "get_physical_info", ...EXPORT_TOOLS])].sort();

type Content = { type: string; text?: string; resource?: { uri: string; mimeType?: string; blob?: string; text?: string } };

/** The text of a tool result's content item (fails clearly if it is not text). */
export function textOf(result: { content: unknown }, index = 0): string {
  const item = (result.content as Content[])[index];
  if (item?.type !== "text" || item.text === undefined) throw new Error(`content[${index}] is not text: ${JSON.stringify(item)}`);
  return item.text;
}

/**
 * Each tool's arguments as advertised to MCP clients: type, with `?` when
 * optional. Written out by hand on purpose, so that making an argument
 * optional or changing its type fails a test.
 */
export const TOOL_ARGS: Record<string, Record<string, string>> = {
  get_activity_samples: { date: "string?" },
  get_activity_samples_range: { from: "string", to: "string" },
  get_body_temperature: { from: "string?", to: "string?" },
  get_cardio_load: { date: "string?" },
  get_cardio_load_history: { period_type: "days|months", count: "number" },
  get_cardio_load_range: { from: "string", to: "string" },
  get_continuous_heart_rate: { date: "string" },
  get_continuous_heart_rate_range: { from: "string", to: "string" },
  get_daily_activity: { date: "string?" },
  get_daily_activity_range: { from: "string", to: "string" },
  get_exercise: { exerciseId: "string", samples: "boolean?", zones: "boolean?" },
  get_exercise_fit: { exerciseId: "string" },
  get_exercise_gpx: { exerciseId: "string" },
  get_exercise_tcx: { exerciseId: "string" },
  get_exercises: { samples: "boolean?", zones: "boolean?" },
  get_nightly_recharge: { date: "string?" },
  get_nightly_recharge_range: { from: "string", to: "string" },
  get_physical_info: {},
  get_skin_temperature: { from: "string?", to: "string?" },
  get_sleep: { date: "string?" },
  get_sleep_range: { from: "string", to: "string" },
  get_sleepwise_alertness: { from: "string?", to: "string?" },
  get_sleepwise_circadian_bedtime: { from: "string?", to: "string?" },
  get_spo2: { from: "string?", to: "string?" },
  get_user_info: {},
};

interface ListedTool {
  name: string;
  inputSchema: { properties?: Record<string, unknown>; required?: string[] };
}

/** Summarise listTools() output in the same shape as TOOL_ARGS. */
export function describeToolArgs(tools: ListedTool[]): Record<string, Record<string, string>> {
  return Object.fromEntries(
    tools.map((tool) => {
      const required = tool.inputSchema.required ?? [];
      const props = Object.entries(tool.inputSchema.properties ?? {}).map(([name, raw]) => {
        const schema = raw as { type?: string; enum?: string[] };
        const type = schema.enum ? schema.enum.join("|") : String(schema.type);
        return [name, required.includes(name) ? type : `${type}?`];
      });
      return [tool.name, Object.fromEntries(props)];
    })
  );
}
