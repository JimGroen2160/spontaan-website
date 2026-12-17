const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const { assessRisk } = require("./software-risk.cjs");
const {
  buildActions,
  completeMeasurement
} = require("./maintenance-actions.cjs");

function readJson(file) {
  return JSON.parse(
    fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")
  );
}

function npm(args, cwd) {
  if (!args.every(arg =>
    /^[a-zA-Z0-9@._/:=+-]+$/.test(arg))) {
    throw new Error("Ongeldig npm-argument");
  }

  const windows = process.platform === "win32";

  const result = spawnSync(
    windows ? process.env.ComSpec || "cmd.exe" : "npm",
    windows
      ? ["/d", "/s", "/c", "npm.cmd " + args.join(" ")]
      : args,
    {
      cwd,
      encoding: "utf8",
      timeout: 90000,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true
    }
  );

  let data = null;

  try {
    data = JSON.parse(result.stdout || "");
  } catch {
    // Missing results remain unknown.
  }

  return {
    code: result.status,
    data,
    error: Boolean(result.error)
  };
}

function updateAdvice(current, latest) {
  if (!current || !latest) return "Controle onvolledig";
  if (current === latest) return "Actueel";

  const before = current.split(".").map(Number);
  const after = latest.split(".").map(Number);

  if (before.some(Number.isNaN) ||
      after.some(Number.isNaN)) {
    return "Handmatig beoordelen";
  }

  if (after[0] !== before[0]) {
    return "Major-versie: eerst compatibiliteit beoordelen";
  }

  return "Regulier onderhoud beoordelen";
}

function collectAudit(result, area) {
  const counts = result.data?.metadata?.vulnerabilities;

  if (result.error || result.data?.error ||
      !counts || !Number.isInteger(counts.total)) {
    return {
      area,
      status: "unavailable",
      counts: null,
      vulnerabilities: []
    };
  }

  const vulnerabilities = Object.entries(
    result.data.vulnerabilities || {}
  ).map(([name, value]) => ({
    package: name,
    severity: value.severity,
    range: value.range,
    direct: value.isDirect,
    advisories: (value.via || [])
      .filter(item => typeof item === "object" && item)
      .map(item => ({
        title: item.title,
        source: item.source,
        severity: item.severity,
        range: item.range,
        url: item.url
      })),
    advice: value.fixAvailable === false
      ? "Nog geen automatische oplossing"
      : value.fixAvailable?.isSemVerMajor
        ? "Ingrijpende versiecorrectie beoordelen"
        : "Compatibele correctie onderzoeken"
  }));

  return {
    area,
    status: "measured",
    counts,
    vulnerabilities
  };
}

async function main() {
  const packages = [];
  const audits = [];

  for (const [area, directory] of [
    ["Website", root],
    ["Studio", path.join(root, "studio")]
  ]) {
    const manifest = readJson(
      path.join(directory, "package.json")
    );

    const lock = readJson(
      path.join(directory, "package-lock.json")
    );

    const dependencies = {
      ...manifest.dependencies,
      ...manifest.devDependencies
    };

    for (const name of Object.keys(dependencies)) {
      const current =
        lock.packages?.[`node_modules/${name}`]?.version || null;

      const result = npm([
        "view", `${name}@latest`, "version",
        "--json", "--fetch-retries=1",
        "--fetch-timeout=15000"
      ], directory);

      const latest =
        result.code === 0 &&
        !result.error &&
        typeof result.data === "string"
          ? result.data
          : null;

      packages.push({
        area,
        package: name,
        current,
        latest,
        advice: updateAdvice(current, latest)
      });

      console.log(area, name, current, latest);
    }

    const result = npm([
      "audit", "--json", "--package-lock-only",
      "--ignore-scripts", "--fetch-retries=1",
      "--fetch-timeout=30000"
    ], directory);

    audits.push(collectAudit(result, area));
  }

  const git = spawnSync(
    "git", ["rev-parse", "HEAD"],
    { cwd: root, encoding: "utf8" }
  );

  const commit = (git.stdout || "").trim();

  if (git.status !== 0 ||
      !/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error("Git-baseline onbekend");
  }

  const report = {
    schemaVersion: 1,
    runtimeMajor: Number(process.versions.node.split(".")[0]),
    checkedAt: new Date().toISOString(),
    commit,
    packages,
    audits
  };

  report.risk = assessRisk(report);

  console.log(
    "Onderhoudsprioriteit:",
    report.risk.priority
  );

  const output = process.argv[2];

  if (!output) {
    throw new Error("Uitvoerbestand ontbreekt");
  }

  fs.mkdirSync(path.dirname(path.resolve(output)), {
    recursive: true
  });

  fs.writeFileSync(
    output,
    JSON.stringify(report, null, 2) + "\n"
  );

  if (process.argv.includes("--publish")) {
    const key = process.env.SPONTAAN_REPORTING_PUBLIC_KEY;
    const token = process.env.SPONTAAN_MAINTENANCE_TOKEN;

    if (!key?.startsWith("sb_publishable_") ||
        !/^[0-9a-f]{64}$/.test(token || "")) {
      throw new Error("Rapportagecredentials ontbreken");
    }

    const response = await fetch(
      "https://wqtpngqematpnswetxxj.supabase.co" +
      "/rest/v1/rpc/submit_software_maintenance",
      {
        method: "POST",
        headers: {
          apikey: key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          p_token: token,
          p_report: report
        }),
        signal: AbortSignal.timeout(30000)
      }
    );

    if (!response.ok) {
      throw new Error(
        "Opslag mislukt: HTTP " + response.status
      );
    }

    const reconciliation = await fetch(
      "https://wqtpngqematpnswetxxj.supabase.co" +
      "/rest/v1/rpc/reconcile_maintenance_actions",
      {
        method: "POST",
        headers: {
          apikey: key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          p_token: token,
          p_measured_at: report.checkedAt,
          p_complete: completeMeasurement(report),
          p_actions: buildActions(report)
        }),
        signal: AbortSignal.timeout(30000)
      }
    );

    if (!reconciliation.ok) {
      throw new Error(
        "Actiereconciliatie mislukt: HTTP " +
        reconciliation.status
      );
    }

    report.openActions = await reconciliation.json();

    if (!Array.isArray(report.openActions)) {
      throw new Error("Onverwachte actierespons");
    }

    fs.writeFileSync(
      output,
      JSON.stringify(report, null, 2) + "\n"
    );
  }

  if (audits.some(a => a.status !== "measured") ||
      packages.some(p => !p.latest || !p.current)) {
    throw new Error("Softwarecontrole onvolledig");
  }

  console.log("Softwarecontrole gereed");
}

module.exports = {
  updateAdvice,
  collectAudit
};

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
