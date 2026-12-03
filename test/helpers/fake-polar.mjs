/**
 * A stand-in for the Polar AccessLink API, used by every test.
 *
 * Most requests are echoed back as JSON ({ method, path, auth }) so a test can
 * assert on exactly which endpoint a tool called. The physical-information
 * transaction flow gets realistic canned responses because the tool chains
 * several requests together.
 */
export const PHYSICAL_INFO = { weight: 72.5, height: 180, "maximum-heart-rate": 190 };

/**
 * Exercise exports, served only for the Accept header Polar documents for each
 * (TCX/GPX: their XML media types; FIT: any type, as in Polar's OpenAPI spec).
 */
export const EXPORTS = {
  fit: { accept: "*/*", contentType: "application/octet-stream", body: new Uint8Array([0x0e, 0x10, 0xd9, 0x07, 0x00, 0xff, 0x2e, 0x46, 0x49, 0x54]) },
  tcx: { accept: "application/vnd.garmin.tcx+xml", contentType: "application/vnd.garmin.tcx+xml", body: `<?xml version="1.0"?><TrainingCenterDatabase><Activities/></TrainingCenterDatabase>` },
  gpx: { accept: "application/gpx+xml", contentType: "application/gpx+xml", body: `<?xml version="1.0"?><gpx version="1.1"><trk><name>Run</name></trk></gpx>` },
};
/** An exercise with no route or file: Polar answers 204 No Content. */
export const EMPTY_EXERCISE_ID = "no-data";

/**
 * @param {string | URL | Request} input
 * @param {RequestInit} [init]
 * @returns {Response}
 */
export function fakePolarFetch(input, init = {}) {
  const url = new URL(input instanceof Request ? input.url : input);
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  const path = url.pathname.replace(/^\/v3/, "") + url.search;
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const tx = path.match(/^\/users\/(\d+)\/physical-information-transactions(?:\/(\d+))?/);
  if (tx) {
    const [, userId, txId] = tx;
    if (!txId && method === "POST") {
      return json({ "transaction-id": 42, "resource-uri": `${url.origin}/v3/users/${userId}/physical-information-transactions/42` }, 201);
    }
    if (txId && method === "GET" && !path.includes("/physical-informations/")) {
      return json({
        "physical-informations": [
          `${url.origin}/v3/users/${userId}/physical-information-transactions/${txId}/physical-informations/7`,
        ],
      });
    }
    if (txId && method === "PUT") return new Response(null, { status: 200 });
    if (path.includes("/physical-informations/")) return json(PHYSICAL_INFO);
  }

  const exportMatch = path.match(/^\/exercises\/([^/]+)\/(fit|tcx|gpx)$/);
  if (exportMatch) {
    const [, exerciseId, format] = exportMatch;
    const { accept, contentType, body } = EXPORTS[format];
    if (headers.get("accept") !== accept) return new Response("Not Acceptable", { status: 406 });
    if (exerciseId === EMPTY_EXERCISE_ID) return new Response(null, { status: 204 });
    return new Response(body, { status: 200, headers: { "Content-Type": contentType } });
  }

  if (path.startsWith("/fail")) return new Response("boom", { status: 500 });

  return json({ method, path, auth: headers.get("authorization") });
}

/** Preload hook for child processes: `node --import ./test/helpers/fake-polar.mjs` */
if (process.env.FAKE_POLAR_PRELOAD === "1") {
  globalThis.fetch = /** @type {typeof fetch} */ (async (input, init) => fakePolarFetch(input, init));
}
