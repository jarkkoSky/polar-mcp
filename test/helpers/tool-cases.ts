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
  { tool: "get_exercise_fit", args: { exerciseId: "abc" }, path: "/exercises/abc/fit" },
  { tool: "get_exercise_tcx", args: { exerciseId: "abc" }, path: "/exercises/abc/tcx" },
  { tool: "get_exercise_gpx", args: { exerciseId: "abc" }, path: "/exercises/abc/gpx" },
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

/** Every tool the servers are expected to expose. */
export const ALL_TOOLS = [...new Set([...TOOL_CASES.map((c) => c.tool), "get_physical_info"])].sort();
