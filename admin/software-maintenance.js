(function () {
  "use strict";

  function element(id) {
    return document.getElementById(id);
  }

  function addText(parent, tag, value) {
    const child = document.createElement(tag);
    child.textContent = String(value ?? "Onbekend");
    parent.appendChild(child);
    return child;
  }

  function formatDate(value) {
    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
      return "Onbekend";
    }

    return date.toLocaleString("nl-NL", {
      timeZone: "Europe/Amsterdam"
    });
  }

  const view = window.softwareMaintenanceView;

  function priorityCell(row, level) {
    const cell = addText(
      row, "td",
      (view.dots[level] || view.dots.unknown) + " " +
      (view.labels[level] || view.labels.unknown)
    );

    cell.style.fontWeight = "700";
    cell.style.color =
      view.colors[level] || view.colors.unknown;

    return cell;
  }

  function renderRisk(risk, measurementAge, audits) {
    const status = element("maintenance-risk-status");
    const table = element("maintenance-risk-signals");

    if (!status || !table) return;

    table.replaceChildren();

    const stale = !Number.isFinite(measurementAge) ||
      measurementAge < -300000 ||
      measurementAge > 36 * 3600000;

    const priority = stale && risk?.priority === "green"
      ? "unknown" : risk?.priority || "unknown";

    status.textContent =
      (view.dots[priority] || view.dots.unknown) + " " +
      (view.labels[priority] || view.labels.unknown) +
      " - " +
      (view.deadlines[priority] || view.deadlines.unknown);

    status.style.color =
      view.colors[priority] || view.colors.unknown;

    status.style.fontWeight = "700";

    const rows = view.riskRows(risk, audits);

    if (stale) {
      rows.push({
        level: "unknown",
        subject: "Meetdatum",
        finding: "Laatste meting is niet actueel.",
        action: "Herstel of herhaal de automatische meting."
      });
    }

    for (const item of rows) {
      const row = document.createElement("tr");

      priorityCell(row, item.level);
      addText(row, "td", item.subject);
      addText(row, "td", item.finding);
      addText(row, "td", item.action);
      addText(
        row, "td",
        view.deadlines[item.level] ||
          view.deadlines.unknown
      );

      table.appendChild(row);
    }
  }

  function renderSecurity(audits) {
    const table = element("maintenance-security");
    const details = element("maintenance-security-details");
    const summary = element("maintenance-security-summary");

    table.replaceChildren();
    details.replaceChildren();

    const result = view.securityRows(audits);

    const counts = audits.map(a =>
      a.status === "measured"
        ? a.area + ": " + a.counts.total + " pakketrecords"
        : a.area + ": meting ontbreekt"
    );

    summary.textContent =
      result.uniqueCount +
      " unieke beveiligingsmeldingen. " +
      counts.join(" | ") +
      ". Ernst volgens de beveiligingsbron.";

    for (const item of result.rows) {
      const row = document.createElement("tr");

      priorityCell(row, item.level);

      addText(row, "td", item.packages.join(", "));

      const description = addText(
        row, "td", item.description
      );

      if (item.source) {
        try {
          const url = new URL(item.source);

          if (
            url.protocol === "https:" &&
            ["github.com", "nvd.nist.gov"].includes(
              url.hostname
            )
          ) {
            const link = addText(
              description, "a", " Bron"
            );
            link.href = url.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          }
        } catch {
          // Invalid source links are not rendered.
        }
      }

      addText(row, "td", item.impact);
      addText(row, "td", item.action);

      table.appendChild(row);
    }

    if (result.rows.length === 0) {
      const row = document.createElement("tr");

      const complete =
        ["Website", "Studio"].every(area =>
          audits.some(a =>
            a.area === area &&
            a.status === "measured"
          )
        ) &&
        audits.every(a =>
          a.status === "measured" &&
          a.counts?.total === 0
        );

      priorityCell(
        row, complete ? "green" : "unknown"
      );

      addText(row, "td", "Website / Studio");

      addText(
        row, "td",
        complete
          ? "Geen kwetsbaarheden gerapporteerd."
          : "Geen volledige advisorydetails beschikbaar."
      );

      addText(row, "td", "Zie laatste meting.");
      addText(row, "td", "Dagelijks monitoren.");

      table.appendChild(row);
    }

    for (const item of result.details) {
      addText(
        details, "li",
        item.area + " | " +
        item.package + " | " +
        (view.labels[
          view.severityLevel(item.severity)
        ] || "Onbekend")
      );
    }
  }

  async function init() {
    const status = element("maintenance-status");

    if (!status) return;

    try {
      const session =
        await window.authHelpers.getCurrentSession();

      const profile =
        await window.authHelpers.getCurrentProfile();

      if (!session?.access_token ||
          profile?.status !== "active" ||
          !["admin", "contentmanager"].includes(profile.role)) {
        throw new Error("Onvoldoende rechten");
      }

      const client =
        window.authHelpers.ensureSupabaseClient();

      const { data, error } = await client.rpc(
        "get_software_maintenance"
      );

      if (error) throw new Error("Rapportage niet beschikbaar");

      const latest = data?.latest;

      if (!latest) {
        status.textContent =
          "Nog geen softwaremetingen beschikbaar.";
        return;
      }

      const age = Date.now() - new Date(latest.checkedAt).getTime();

      const incomplete =
        latest.audits.some(a => a.status !== "measured") ||
        latest.packages.some(p => !p.latest || !p.current);

      const updates = latest.packages.filter(
        p => p.current && p.latest && p.current !== p.latest
      ).length;

      const stale = !Number.isFinite(age) ||
        age > 36 * 60 * 60 * 1000;

      status.textContent =
        "Laatste controle: " + formatDate(latest.checkedAt) +
        ". Versieverschillen: " + updates +
        (incomplete ? ". Controle onvolledig." : ".") +
        (stale ? " Let op: meting is verouderd." : "");

      renderRisk(latest.risk, age, latest.audits);

      const tbody = element("maintenance-packages");
      tbody.replaceChildren();

      for (const item of latest.packages) {
        const row = document.createElement("tr");

        for (const value of [
          item.area,
          item.package,
          item.current,
          item.latest,
          item.advice
        ]) {
          addText(row, "td", value);
        }

        tbody.appendChild(row);
      }

      renderSecurity(latest.audits);

      const history = element("maintenance-history");
      history.replaceChildren();

      const records = data.history || [];

      for (let index = 0; index < records.length; index++) {
        const record = records[index];

        const previous = records[index + 1];

        const previousVersions = new Map(
          (previous?.packages || []).map(p => [
            p.area + "/" + p.package, p.current
          ])
        );

        const changes = previous
          ? record.packages.filter(p =>
              previousVersions.has(p.area + "/" + p.package) &&
              previousVersions.get(p.area + "/" + p.package)
                !== p.current
            )
          : [];

        const item = addText(
          history, "li",
          formatDate(record.checkedAt) +
          " - bronversie " + record.commit.slice(0, 8)
        );

        for (const change of changes) {
          addText(item, "p",
            change.package + ": " +
            previousVersions.get(
              change.area + "/" + change.package
            ) + " naar " + change.current
          );
        }
      }
    } catch {
      status.textContent =
        "Softwareonderhoudsrapportage niet beschikbaar.";
    }
  }

  window.softwareMaintenance = { init };
})();
