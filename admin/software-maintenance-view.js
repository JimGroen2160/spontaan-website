(function (root) {
  "use strict";

  const labels = {
    green: "Laag",
    yellow: "Middel",
    orange: "Hoog",
    red: "Kritiek / urgent",
    unknown: "Onbekend"
  };

  const colors = {
    green: "#166534",
    yellow: "#854d0e",
    orange: "#9a3412",
    red: "#991b1b",
    unknown: "#4b5563"
  };

  const dots = {
    green: "\u{1F7E2}",
    yellow: "\u{1F7E1}",
    orange: "\u{1F7E0}",
    red: "\u{1F534}",
    unknown: "\u26AA"
  };

  const deadlines = {
    green: "Regulier onderhoud",
    yellow: "Binnen 30 dagen",
    orange: "Binnen 7 dagen",
    red: "Binnen 24 uur",
    unknown: "Gegevens aanvullen"
  };

  const order = {
    red: 4, orange: 3, unknown: 2,
    yellow: 1, green: 0
  };

  // Reviewed GitHub advisories, research date 2026-12-11.
  // These descriptions concern the generic vulnerability.
  // Exploitability within Spontaan is not established.

  const knownAdvisories = [
    {
      ids: [
        "GHSA-9j36-46c5-8qff",
        "CVE-2026-141399"
      ],
      cve: "CVE-2026-141399",
      description: "Stackuitputting bij serialisatie",
      impact: "Verwerkingsfout of procesuitval bij onbetrouwbare selectorinvoer.",
      fixed: "8.1.0"
    },
    {
      ids: [
        "GHSA-2xp8-p559-r942",
        "CVE-2026-141400"
      ],
      cve: "CVE-2026-141400",
      description: "Stackoverflow in CSS-parser",
      impact: "Uitval van de parser bij diep geneste selectorinvoer.",
      fixed: "8.1.0"
    },
    {
      ids: [
        "GHSA-4x64-245j-54h4",
        "CVE-2026-141401"
      ],
      cve: "CVE-2026-141401",
      description: "CSS-injectie en scope-escape",
      impact: "Doorbreken van CSS-afbakening bij verwerking van onbetrouwbare selectors.",
      fixed: "8.1.0"
    }
  ];

  function severityLevel(severity) {
    switch (severity) {
      case "critical": return "red";
      case "high": return "orange";
      case "moderate":
      case "medium": return "yellow";
      case "low": return "green";
      default: return "unknown";
    }
  }

  function highest(first, second) {
    return order[second] > order[first]
      ? second : first;
  }

  function identifyAdvisory(advisory) {
    const source = [
      advisory.url,
      advisory.source,
      advisory.title
    ].filter(Boolean).join(" ");

    const match = knownAdvisories.find(item =>
      item.ids.some(id => source.includes(id))
    );

    return {
      identity: match?.cve ||
        advisory.url ||
        advisory.source ||
        advisory.title ||
        null,
      known: match || null
    };
  }

  function securityRows(audits = []) {
    const unique = new Map();
    const details = [];
    const unknownAreas = [];

    for (const audit of audits) {
      if (audit.status !== "measured") {
        unknownAreas.push(audit.area);
        continue;
      }

      for (const item of audit.vulnerabilities || []) {
        details.push({
          area: audit.area,
          package: item.package,
          severity: item.severity
        });

        for (const advisory of item.advisories || []) {
          const identified = identifyAdvisory(advisory);

          if (!identified.identity) {
            unknownAreas.push(audit.area);
            continue;
          }

          const key = String(identified.identity);
          const known = identified.known;
          const level = severityLevel(
            advisory.severity || item.severity
          );

          if (!unique.has(key)) {
            unique.set(key, {
              level,
              packages: new Set(),
              description: known
                ? known.cve + " - " + known.description
                : advisory.title || "Onbekende beveiligingsmelding",
              impact: known
                ? known.impact
                : "Projectspecifieke impact nog niet vastgesteld.",
              action: known
                ? "Herstelversie " + known.fixed +
                  "; compatibiliteit eerst valideren."
                : "Raadpleeg beveiligingsbron en beoordeel blootstelling.",
              source: advisory.url || null
            });
          }

          const row = unique.get(key);

          row.level = highest(row.level, level);
          row.packages.add(item.package);
        }
      }
    }

    const rows = [...unique.values()].map(row => ({
      ...row,
      packages: [...row.packages].sort()
    }));

    for (const area of new Set(unknownAreas)) {
      rows.push({
        level: "unknown",
        packages: [area],
        description: "Onvolledige beveiligingsgegevens",
        impact: "Geen betrouwbare risicoclassificatie beschikbaar.",
        action: "Herstel de meting of beveiligingsbron.",
        source: null
      });
    }

    return {
      rows: rows.sort(
        (a, b) => order[b.level] - order[a.level]
      ),
      details,
      uniqueCount: unique.size
    };
  }

  function riskRows(risk, audits = []) {
    if (!risk || !Array.isArray(risk.signals)) {
      return [{
        level: "unknown",
        subject: "Risicobeoordeling",
        finding: "Geen beoordeling beschikbaar.",
        action: "Voer de onderhoudsmeting uit."
      }];
    }

    const groups = new Map();

    function add(key, row) {
      const current = groups.get(key);

      if (!current) {
        groups.set(key, row);
        return;
      }

      current.level = highest(
        current.level, row.level
      );
    }

    const security = securityRows(audits);
    const securityAreas = audits.filter(
      a => a.status === "measured" &&
        a.counts?.total > 0
    );

    for (const audit of securityAreas) {
      const level =
        audit.counts.critical > 0 ||
        audit.counts.high > 0
          ? "red"
          : risk.signals.some(s =>
              s.code === "audit-" + audit.area ||
              s.code.startsWith(
                "fix-risk-" + audit.area + "-"
              )
            ) &&
            risk.signals.some(s =>
              s.code.startsWith("combined-advisories-") ||
              s.code.startsWith(
                "fix-risk-" + audit.area + "-"
              )
            )
            ? "orange" : "yellow";

      add("security-" + audit.area, {
        level,
        subject: audit.area + " - beveiliging",
        finding:
          audit.counts.total +
          " geraakte pakketrecords. " +
          "Hoog: " + audit.counts.high +
          "; kritiek: " + audit.counts.critical +
          ". Exploitatie binnen Spontaan niet vastgesteld.",
        action: level === "red"
          ? "Beoordeel blootstelling direct en bepaal herstelmaatregel."
          : "Beoordeel de compatibele herstelroute; geen geforceerde update."
      });
    }

    for (const signal of risk.signals) {
      const code = signal.code || "";

      if (
        code.startsWith("fix-risk-") ||
        code.startsWith("audit-") ||
        code.startsWith("severe-") ||
        code.startsWith("combined-advisories-")
      ) {
        continue;
      }

      if (
        code === "regular-updates" ||
        code === "total-backlog" ||
        code.startsWith("area-backlog-")
      ) {
        add("backlog", {
          level: signal.level,
          subject: "Onderhoudsachterstand",
          finding:
            risk.updateCount +
            " versieverschillen. Gelijktijdige updates vereisen gezamenlijke regressievalidatie.",
          action: "Plan gebundeld onderhoud; prioriteer beveiligingscorrecties."
        });
        continue;
      }

      if (code === "major-updates") {
        add(code, {
          level: signal.level,
          subject: "Major-updates",
          finding:
            risk.majorCount +
            " major-updates. Compatibiliteit met de huidige configuratie is niet bewezen.",
          action: "Controleer migratiehandleidingen en peer dependencies; bouw en test voor vrijgave."
        });
        continue;
      }

      if (code.startsWith("related-")) {
        const family = code.slice("related-".length);

        add(code, {
          level: signal.level,
          subject: family,
          finding: signal.reason,
          action: family === "Testautomatisering"
            ? "Valideer Playwright, Axe en Lighthouse gezamenlijk."
            : family === "Sanity Studio"
              ? "Valideer Studio-build, Vision, React en peer dependencies."
              : "Valideer de samenhangende compiler- en lintconfiguratie."
        });
        continue;
      }

      add(code, {
        level: signal.level,
        subject: signal.subject || signal.category,
        finding: signal.reason,
        action: signal.advice
      });
    }

    if (security.uniqueCount > 0) {
      add("security-total", {
        level: risk.signals.some(s =>
          s.code.startsWith("combined-advisories-")
        ) ? "orange" : "yellow",
        subject: "Gecombineerd beveiligingsrisico",
        finding:
          security.uniqueCount +
          " unieke beveiligingsmeldingen; " +
          "afhankelijke pakketrecords zijn niet als extra kwetsbaarheden geteld.",
        action: "Beoordeel de onderliggende oorzaken gezamenlijk."
      });
    }

    if (risk.incomplete || risk.stale) {
      add("measurement-unknown", {
        level: "unknown",
        subject: "Meetkwaliteit",
        finding: "Gegevens onvolledig of verouderd.",
        action: "Herstel de dagelijkse controle."
      });
    }

    if (!groups.size) {
      add("no-findings", {
        level: "green",
        subject: "Onderhoud",
        finding: "Geen actuele onderhoudsafwijkingen gerapporteerd.",
        action: "Dagelijks monitoren."
      });
    }

    return [...groups.values()].sort(
      (a, b) => order[b.level] - order[a.level]
    );
  }

  function formatAssessmentDeadline(action, now = Date.now()) {
    const recommendation = action.recommendation || "";
    const planned = recommendation.match(
      /Herbeoordelen uiterlijk (\d{4}-\d{2}-\d{2})[.]/
    );

    if (action.priority === "unknown") {
      return "Gegevens aanvullen; risicotermijn onbekend";
    }

    if (action.priority === "green") {
      return "Regulier onderhoud";
    }

    let due = action.assessment_due_at;

    if (action.priority === "yellow" && planned) {
      const today = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Amsterdam"
      }).format(new Date(now));

      return today > planned[1]
        ? "Herbeoordelingstermijn overschreden"
        : "";
    }

    if (action.status === "deferred" &&
        action.review_after &&
        action.priority !== "red") {
      due = action.review_after;
    }

    const deadline = Date.parse(due || "");

    if (!Number.isFinite(deadline)) {
      return "Uiterste beoordelingsdatum onbekend";
    }

    const formatted = new Intl.DateTimeFormat("nl-NL", {
      timeZone: "Europe/Amsterdam",
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(deadline));

    const remaining = deadline - now;

    if (remaining <= 0) {
      return "Termijn overschreden | Uiterlijk: " + formatted;
    }

    const hours = Math.ceil(remaining / 3600000);
    const duration = hours >= 24
      ? Math.ceil(hours / 24) + " dagen"
      : hours + " uur";

    return "Beoordelen uiterlijk: " + formatted +
      " | Resterend: " + duration;
  }

  const api = {
    labels,
    colors,
    dots,
    deadlines,
    formatAssessmentDeadline,
    severityLevel,
    securityRows,
    riskRows
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.softwareMaintenanceView = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
