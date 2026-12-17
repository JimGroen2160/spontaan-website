"use strict";

const { assessPackages, majorUpdate } = require("./software-maintenance-policy.cjs");

const POLICY = Object.freeze({
  version: 2,
  relatedAdvisories: 3,
  relatedUpdates: 3,
  areaBacklog: 5,
  totalBacklog: 8,
  staleHours: 36
});

const LEVEL = {
  green: 0,
  yellow: 1,
  orange: 2,
  red: 3
};

function assessRisk(report, now = Date.now()) {
  const packages = report.packages || [];
  const audits = report.audits || [];

  const signals = [];

  function add(code, level, category, reason, impact, advice) {
    signals.push({
      code,
      level,
      category,
      reason,
      impact,
      advice
    });
  }

  const assessments = assessPackages(report, now);
  const availableUpdates = packages.filter(
    p => p.current && p.latest &&
      p.current !== p.latest
  );
  const updates = assessments.filter(p => p.backlog);

  const majorUpdates = updates.filter(majorUpdate);

  const planned = new Map();

  for (const item of assessments) {
    if (item.disposition !== "planned-review") continue;
    if (!planned.has(item.group)) planned.set(item.group, []);
    planned.get(item.group).push(item);
  }

  for (const [group, items] of planned) {
    add(
      "planned-review-" + group,
      "yellow",
      "Gepland compatibiliteitsonderzoek",
      items.map(p => p.package + ": " + p.current +
        " -> " + p.latest).join("; "),
      "Upgradecompatibiliteit is nog niet bewezen.",
      items.map(p => p.reason).join(" ") +
        " Herbeoordelen uiterlijk " + items[0].reviewBefore + "."
    );
    signals[signals.length - 1].subject = group;
  }

  const advisories = new Map();

  for (const audit of audits) {
    if (audit.status !== "measured") continue;

    const counts = audit.counts || {};

    if ((counts.high || 0) > 0 ||
        (counts.critical || 0) > 0) {
      add(
        "severe-" + audit.area,
        "red",
        "Uitstelrisico",
        audit.area + " bevat hoge of kritieke pakketmeldingen.",
        "Hoge of kritieke bronclassificatie; projectspecifieke blootstelling vereist directe beoordeling.",
        "Beoordeel blootstelling en herstel met voorrang."
      );
    }

    if ((counts.moderate || 0) > 0 ||
        (counts.low || 0) > 0) {
      add(
        "audit-" + audit.area,
        "yellow",
        "Uitstelrisico",
        audit.area + " bevat beveiligingsmeldingen.",
        "De kwetsbare pakketversies blijven aanwezig totdat herstel is toegepast.",
        "Beoordeel bereikbaarheid, impact en beschikbare oplossingen."
      );
    }

    for (const vulnerability of audit.vulnerabilities || []) {
      for (const advisory of vulnerability.advisories || []) {
        const identity = advisory.url ||
          advisory.source ||
          advisory.title;

        if (!identity) continue;

        const key = String(identity);

        if (!advisories.has(key)) {
          advisories.set(key, {
            identity: key,
            package: vulnerability.package,
            severity: advisory.severity ||
              vulnerability.severity,
            areas: new Set()
          });
        }

        advisories.get(key).areas.add(audit.area);
      }

      if (
        vulnerability.advice ===
          "Ingrijpende versiecorrectie beoordelen" ||
        vulnerability.advice ===
          "Nog geen automatische oplossing"
      ) {
        add(
          "fix-risk-" + audit.area + "-" +
            vulnerability.package,
          "orange",
          "Updaterisico",
          vulnerability.package +
            " heeft geen aangetoonde eenvoudige herstelroute.",
          "Compatibiliteit van de herstelversie is niet aangetoond.",
          "Geen geforceerde update; controleer de volledige keten."
        );
      }
    }
  }

  const groups = new Map();

  for (const advisory of advisories.values()) {
    if (!["low", "moderate", "medium"].includes(
      advisory.severity
    )) continue;

    const name = advisory.package;

    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(advisory);
  }

  for (const [name, records] of groups) {
    if (records.length < POLICY.relatedAdvisories) {
      continue;
    }

    add(
      "combined-advisories-" + name,
      "orange",
      "Cumulatief risico",
      records.length +
        " unieke beveiligingsmeldingen in " + name + ".",
      "Dezelfde technische component kent meerdere zwakke plekken.",
      "Beoordeel gecombineerde blootstelling en herstelprioriteit."
    );
  }

  if (updates.length > 0) {
    add(
      "regular-updates",
      "yellow",
      "Uitstelrisico",
      updates.length + " softwareversies wijken af.",
      "De actuele lockfiles wijken af van beschikbare pakketversies.",
      "Bundel reguliere updates in een onderhoudsmoment."
    );
  }

  if (majorUpdates.length > 0) {
    add(
      "major-updates",
      "orange",
      "Updaterisico",
      majorUpdates.length + " major-updates beschikbaar.",
      "Major-versieovergangen vereisen controle van gewijzigde API-contracten en peer dependencies.",
      "Controleer release notes, peer dependencies en regressies."
    );
  }

  if (updates.length >= POLICY.totalBacklog) {
    add(
      "total-backlog",
      "orange",
      "Cumulatief risico",
      updates.length + " gelijktijdige versieverschillen.",
      "Groeiende onderhoudsachterstand en complexere toekomstige updates.",
      "Plan samenhangend onderhoud; stel updates niet onbeperkt uit."
    );
  }

  const areas = new Set(updates.map(p => p.area));

  for (const area of areas) {
    const count = updates.filter(p => p.area === area).length;

    if (count < POLICY.areaBacklog) continue;

    add(
      "area-backlog-" + area,
      "orange",
      "Cumulatief risico",
      count + " versieverschillen binnen " + area + ".",
      "Gezamenlijke wijziging vereist een gecombineerde regressiecontrole.",
      "Beoordeel compatibiliteit van deze updates als geheel."
    );
  }

  const families = [
    {
      name: "Sanity Studio",
      match: p => p.package === "sanity" ||
        p.package.startsWith("@sanity/") ||
        ["react", "react-dom", "styled-components",
          "@types/react"].includes(p.package)
    },
    {
      name: "Testautomatisering",
      match: p => [
        "@playwright/test",
        "@axe-core/playwright",
        "lighthouse"
      ].includes(p.package)
    },
    {
      name: "TypeScript en linting",
      match: p => [
        "typescript",
        "@types/node",
        "@sanity/eslint-config-studio",
        "eslint"
      ].includes(p.package)
    }
  ];

  for (const family of families) {
    const related = updates.filter(family.match);

    if (related.length < POLICY.relatedUpdates) continue;

    add(
      "related-" + family.name,
      "orange",
      "Afhankelijkheidsrisico",
      related.length + " updates in " + family.name + ".",
      "Compatibiliteit van deze softwarefamilie is nog niet gezamenlijk gevalideerd.",
      "Controleer deze samenhangende onderdelen gezamenlijk."
    );
  }

  const measuredAt = Date.parse(report.checkedAt);
  const age = now - measuredAt;

  const stale = !Number.isFinite(age) ||
    age < -300000 ||
    age > POLICY.staleHours * 3600000;

  const incomplete =
    packages.length === 0 ||
    !["Website", "Studio"].every(area =>
      audits.some(a =>
        a.area === area &&
        a.status === "measured" &&
        Number.isInteger(a.counts?.total)
      )
    ) ||
    packages.some(p => !p.current || !p.latest);

  if (stale || incomplete) {
    add(
      "measurement-unknown",
      "unknown",
      "Onzekerheid",
      "Metingen zijn onvolledig of verouderd.",
      "De actuele onderhoudsrisico's kunnen niet volledig worden vastgesteld.",
      "Herstel de meting; behandel ontbrekende gegevens niet als veilig."
    );
  }

  const highest = signals.reduce(
    (result, signal) =>
      LEVEL[signal.level] > LEVEL[result]
        ? signal.level : result,
    "green"
  );

  const priority =
    highest === "green" && (incomplete || stale)
      ? "unknown" : highest;

  return {
    policyVersion: POLICY.version,
    priority,
    incomplete,
    stale,
    updateCount: updates.length,
    majorCount: majorUpdates.length,
    availableUpdateCount: availableUpdates.length,
    availableMajorCount: availableUpdates.filter(majorUpdate).length,
    assessments,
    advisoryCount: advisories.size,
    signals
  };
}

module.exports = {
  POLICY,
  assessRisk
};
