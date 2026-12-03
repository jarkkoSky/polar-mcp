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

  if (path.startsWith("/fail")) return new Response("boom", { status: 500 });

  return json({ method, path, auth: headers.get("authorization") });
}

/** Preload hook for child processes: `node --import ./test/helpers/fake-polar.mjs` */
if (process.env.FAKE_POLAR_PRELOAD === "1") {
  globalThis.fetch = /** @type {typeof fetch} */ (async (input, init) => fakePolarFetch(input, init));
}
