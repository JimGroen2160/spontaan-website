const buckets = new Map();

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).end();
  }

  const allowedOrigins = [
    "https://spontaan-angerlo.nl",
    "https://www.spontaan-angerlo.nl"
  ];

  if (!allowedOrigins.includes(req.headers.origin)) {
    return res.status(403).end();
  }

  const agent = String(req.headers["user-agent"] || "");

  if (!agent || /bot|crawler|spider|lighthouse/i.test(agent)) {
    return res.status(204).end();
  }

  const now = Date.now();

  for (const [key, value] of buckets) {
    if (value.expires <= now) buckets.delete(key);
  }

  const key = "instance";
  const limit = buckets.get(key) || {
    count: 0,
    expires: now + 60000
  };

  if (limit.count >= 120) {
    return res.status(429).end();
  }

  limit.count++;
  buckets.set(key, limit);

  const secret = process.env.SPONTAAN_REPORTING_KEY;

  if (!secret || !secret.startsWith("sb_secret_")) {
    return res.status(503).end();
  }

  try {
    const response = await fetch(
      "https://wqtpngqematpnswetxxj.supabase.co/rest/v1/rpc/record_website_visit",
      {
        method: "POST",
        headers: {
          apikey: secret,
          "Content-Type": "application/json"
        },
        body: "{}"
      }
    );

    return res.status(response.ok ? 204 : 503).end();

  } catch {
    return res.status(503).end();
  }
};