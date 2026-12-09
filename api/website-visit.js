const allowedOrigins = [
  "https://spontaan-angerlo.nl",
  "https://www.spontaan-angerlo.nl"
];

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).end();
  }

  if (!allowedOrigins.includes(req.headers.origin)) {
    return res.status(403).end();
  }

  const site = req.headers["sec-fetch-site"];

  if (site !== "same-origin") {
    return res.status(403).end();
  }

  const agent = String(req.headers["user-agent"] || "");

  if (!agent || /bot|crawler|spider|lighthouse/i.test(agent)) {
    return res.status(204).end();
  }

  const key = process.env.SPONTAAN_REPORTING_PUBLIC_KEY;
  const token = process.env.SPONTAAN_VISIT_TOKEN;

  if (!key || !key.startsWith("sb_publishable_") ||
      !token || !/^[0-9a-f]{64}$/.test(token)) {
    return res.status(503).end();
  }

  try {
    const response = await fetch(
      "https://wqtpngqematpnswetxxj.supabase.co/rest/v1/rpc/submit_website_visit",
      {
        method: "POST",
        headers: {
          apikey: key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ p_token: token }),
        signal: AbortSignal.timeout(5000)
      }
    );

    if (!response.ok) return res.status(503).end();

    const accepted = await response.json();

    return res.status(
      accepted === true ? 204 : 429
    ).end();
  } catch {
    return res.status(503).end();
  }
};