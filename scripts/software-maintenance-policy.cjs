"use strict";

const RULES = [
  {
    package: "@types/node",
    area: "Website",
    current: "24.19.5",
    latest: "26.6.12",
    kind: "compatible-hold",
    group: "Node.js-typedefinities",
    runtimeMajor: 24,
    reviewBefore: "2027-03-31",
    reason: "Typedefinities volgen de gekozen Node.js 24-runtime."
  },
  {
    package: "dotenv",
    area: "Website",
    current: "16.6.1",
    latest: "18.0.10",
    kind: "planned-review",
    group: "dotenv",
    reviewBefore: "2027-01-31",
    reason: "Configuratiegedrag en omgevingsscheiding testen."
  },
  {
    package: "sanity",
    area: "Studio",
    current: "6.28.2",
    latest: "7.1.0",
    kind: "planned-review",
    group: "Sanity Studio en Vision",
    reviewBefore: "2027-01-31",
    reason: "Gezamenlijke migratie en Studio-regressie onderzoeken."
  },
  {
    package: "@sanity/vision",
    area: "Studio",
    current: "6.28.2",
    latest: "7.1.0",
    kind: "planned-review",
    group: "Sanity Studio en Vision",
    reviewBefore: "2027-01-31",
    reason: "Vision en Sanity gezamenlijk valideren."
  },
  {
    package: "typescript",
    area: "Studio",
    current: "5.9.3",
    latest: "7.0.2",
    kind: "planned-review",
    group: "TypeScript",
    reviewBefore: "2027-03-31",
    reason: "Compiler- en toolingcompatibiliteit onderzoeken."
  },
  {
    package: "typescript",
    area: "Studio",
    current: "6.0.3",
    latest: "7.1.2",
    kind: "compatible-hold",
    group: "TypeScript 6-compatibiliteit",
    runtimeMajor: 24,
    reviewBefore: "2027-03-31",
    reason: "TypeScript 7.1.2 is beproefd maar faalt in bestaande ESLint-tooling; typescript-eslint 8.79.0 vereist TypeScript >=4.8.4 <6.1.0.",
    requires: [
      { area: "Studio", package: "sanity", current: "7.1.0", latest: "7.1.0" },
      { area: "Studio", package: "@sanity/eslint-config-studio", current: "7.0.0", latest: "7.0.0" },
      { area: "Studio", package: "eslint", current: "10.17.0", latest: "10.17.0" }
    ]
  }
];

function version(value) {
  return typeof value === "string" &&
    /^[0-9]+[.][0-9]+[.][0-9]+$/.test(value)
      ? value.split(".").map(Number)
      : null;
}

function majorUpdate(item) {
  const current = version(item.current);
  const latest = version(item.latest);

  return Boolean(current && latest &&
    latest[0] > current[0]);
}

function assessPackages(report, now = Date.now()) {
  const packages = report.packages || [];
  const audits = report.audits || [];

  const measurementAge =
    now - Date.parse(report.checkedAt);

  const complete =
    Number.isFinite(measurementAge) &&
    measurementAge >= -300000 &&
    measurementAge <= 36 * 3600000 &&
    packages.length > 0 &&
    packages.every(p =>
      version(p.current) && version(p.latest)
    ) &&
    ["Website", "Studio"].every(area =>
      audits.some(a =>
        a.area === area &&
        a.status === "measured" &&
        Number.isInteger(a.counts?.total)
      )
    );

  function clearArea(area) {
    return complete &&
      audits.some(a =>
        a.area === area &&
        a.status === "measured" &&
        a.counts.total === 0 &&
        !(a.vulnerabilities || []).length
      );
  }

  return packages.map(item => {
    const changed = Boolean(
      item.current && item.latest &&
      item.current !== item.latest
    );

    const major = majorUpdate(item);

    const result = {
      area: item.area,
      package: item.package,
      current: item.current,
      latest: item.latest,
      major,
      backlog: changed,
      disposition: changed
        ? "unreviewed"
        : "current",
      recommended: changed
        ? "Nog te beoordelen"
        : item.current,
      reason: changed
        ? "Beschikbare update inhoudelijk beoordelen."
        : "Actueel",
      reviewBefore: null,
      group: null
    };

    if (!version(item.current) ||
        !version(item.latest)) {
      result.disposition = "unknown";
      result.recommended = "Onbekend";
      return result;
    }

    if (!changed || !major) {
      return result;
    }

    const rule = RULES.find(r =>
      r.area === item.area &&
      r.package === item.package &&
      r.current === item.current &&
      r.latest === item.latest
    );

    if (!rule || !clearArea(item.area)) {
      return result;
    }

    if (now > Date.parse(
      rule.reviewBefore + "T23:59:59Z"
    )) {
      return result;
    }

    if (rule.runtimeMajor &&
        report.runtimeMajor !== rule.runtimeMajor) {
      return result;
    }

    if (!(rule.requires || []).every(required =>
      packages.some(p =>
        p.area === required.area &&
        p.package === required.package &&
        p.current === required.current &&
        p.latest === required.latest
      ) &&
      clearArea(required.area)
    )) {
      return result;
    }

    const groupRules = RULES.filter(r =>
      r.group === rule.group
    );

    if (!groupRules.every(r =>
      packages.some(p =>
        p.package === r.package &&
        p.area === r.area &&
        p.current === r.current &&
        p.latest === r.latest
      ) &&
      clearArea(r.area)
    )) {
      return result;
    }

    return {
      ...result,
      backlog: false,
      disposition: rule.kind,
      recommended: item.current,
      reason: rule.reason,
      reviewBefore: rule.reviewBefore,
      group: rule.group
    };
  });
}

module.exports = {
  assessPackages,
  majorUpdate
};
