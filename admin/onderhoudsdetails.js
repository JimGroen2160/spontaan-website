(function () {
  "use strict";

  const byId = id => document.getElementById(id);
  const view = window.softwareMaintenanceView;

  function add(parent, tag, value) {
    const element = document.createElement(tag);

    element.textContent =
      String(value ?? "Onbekend");

    parent.appendChild(element);
    return element;
  }

  function render(title, headings, rows) {
    byId("details-title").textContent = title;

    const head = byId("details-head");
    const body = byId("details-rows");

    head.replaceChildren();
    body.replaceChildren();

    for (const heading of headings) {
      add(head, "th", heading).scope = "col";
    }

    for (const values of rows) {
      const row = document.createElement("tr");

      for (const value of values) {
        add(row, "td", value);
      }

      body.appendChild(row);
    }

    byId("details-content").hidden = false;

    byId("details-status").textContent =
      rows.length
        ? rows.length + " records"
        : "Geen records voor dit overzicht.";
  }

  async function init() {
    try {
      const session =
        await window.authHelpers.getCurrentSession();

      const profile =
        await window.authHelpers.getCurrentProfile();

      if (
        !session?.access_token ||
        profile?.status !== "active" ||
        !["admin","contentmanager"].includes(profile.role)
      ) {
        throw new Error("Geen toegang");
      }

      const client =
        window.authHelpers.ensureSupabaseClient();

      const mode = new URLSearchParams(
        location.search
      ).get("view");

      if (mode === "deferred") {
        const { data, error } = await client.rpc(
          "get_maintenance_actions",
          { p_status: "deferred" }
        );

        if (error || !Array.isArray(data)) {
          throw new Error("Geen gegevens");
        }

        render(
          "Uitgestelde onderhoudspunten",
          [
            "Prioriteit", "Onderwerp",
            "Onderbouwing", "Herbeoordeling"
          ],
          data.map(item => [
            view.labels[item.priority],
            item.subject,
            item.rationale,
            new Date(item.review_after)
              .toLocaleDateString("nl-NL")
          ])
        );

        return;
      }

      const { data, error } = await client.rpc(
        "get_software_maintenance"
      );

      if (error || !data?.latest) {
        throw new Error("Geen meetgegevens");
      }

      if (mode === "versions") {
        render(
          "Softwareversies",
          [
            "Onderdeel","Software",
            "Huidig","Beschikbaar","Advies"
          ],
          data.latest.packages.map(item => {
            const assessment = data.latest.risk?.assessments?.find(
              p => p.area === item.area && p.package === item.package
            );
            const advice = assessment
              ? assessment.reason +
                " | Voorlopig behouden: " + assessment.recommended +
                (assessment.reviewBefore
                  ? " | Herbeoordeling: " + assessment.reviewBefore
                  : "")
              : item.advice;
            return [item.area, item.package,
              item.current, item.latest, advice];
          })
        );

        return;
      }

      if (mode === "security") {
        const result = view.securityRows(
          data.latest.audits
        );

        render(
          "Beveiligingsdetails",
          [
            "Ernst","Pakket","Kwetsbaarheid",
            "Gevolg bij exploitatie","Actie","Bron"
          ],
          result.rows.map(item => [
            view.labels[item.level],
            item.packages.join(", "),
            item.description,
            item.impact,
            item.action,
            item.source || "Niet beschikbaar"
          ])
        );

        return;
      }

      throw new Error("Onbekend overzicht");

    } catch {
      byId("details-content").hidden = true;

      byId("details-status").textContent =
        "Overzicht niet beschikbaar of geen toegang.";
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
