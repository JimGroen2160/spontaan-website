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

      const security = element("maintenance-security");
      security.replaceChildren();

      for (const audit of latest.audits) {
        if (audit.status !== "measured") {
          addText(
            security, "li",
            audit.area + ": controle niet beschikbaar"
          );
          continue;
        }

        addText(
          security, "li",
          audit.area + ": " + audit.counts.total +
          " kwetsbare pakketrecords. Hoog: " +
          audit.counts.high + ", kritiek: " +
          audit.counts.critical + "."
        );

        for (const vulnerability of audit.vulnerabilities) {
          const item = addText(
            security, "li",
            vulnerability.package + " - " +
            vulnerability.severity + " - " +
            vulnerability.advice
          );

          for (const advisory of vulnerability.advisories || []) {
            addText(item, "p", advisory.title);
          }
        }
      }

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
