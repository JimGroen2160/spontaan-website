(function () {
  "use strict";

  const view = window.softwareMaintenanceView;
  const byId = id => document.getElementById(id);

  let client;
  let profile;
  let selectedAction;

  const statuses = {
    open: "Openstaand",
    in_progress: "In behandeling",
    deferred: "Uitgesteld",
    resolved: "Opgelost",
    not_applicable: "Niet van toepassing"
  };

  function cell(row, value) {
    const td = document.createElement("td");
    td.textContent = String(value ?? "Onbekend");
    row.appendChild(td);
    return td;
  }

  function priorityCell(row, level) {
    const td = cell(
      row,
      (view.dots[level] || view.dots.unknown) +
      " " +
      (view.labels[level] || view.labels.unknown)
    );

    td.style.color =
      view.colors[level] || view.colors.unknown;

    td.style.fontWeight = "700";
  }

  function recommendationWithDeadline(action) {
    const recommendation = action.recommendation || "";
    const deadline = view.deadlines[action.priority] || "";

    const hasPlannedDate =
      /Herbeoordelen uiterlijk [0-9]{4}-[0-9]{2}-[0-9]{2}[.]/.test(
        recommendation
      );

    // Specific policy dates replace the generic medium
    // priority deadline. Urgent and unknown risk deadlines
    // must remain visible.

    if (action.priority === "yellow" && hasPlannedDate) {
      return recommendation;
    }

    return [recommendation, deadline]
      .filter(Boolean)
      .join(" | ");
  }

  function openReview(action) {
    selectedAction = action;

    byId("maintenance-review-subject")
      .textContent = action.subject;

    byId("maintenance-review-status").value =
      "in_progress";

    byId("maintenance-rationale").value = "";
    byId("maintenance-review-date").value = "";
    byId("maintenance-review-message").textContent = "";

    byId("maintenance-dialog").showModal();
  }

  async function rpc(name, args) {
    const { data, error } = await client.rpc(name, args);

    if (error) {
      throw new Error(error.message || "Rapportagefout");
    }

    return data;
  }

  async function render() {
    const status = byId("maintenance-status");
    const table = byId("maintenance-actions");
    const overall = byId("maintenance-risk-status");

    table.replaceChildren();
    overall.textContent = "";

    try {
      const [actions, control] = await Promise.all([
        rpc("get_maintenance_actions", {
          p_status: "open"
        }),
        rpc("get_maintenance_control")
      ]);

      if (!Array.isArray(actions)) {
        throw new Error("Ongeldige actierespons");
      }

      status.textContent =
        "Openstaande onderhoudspunten: " +
        actions.length;

      if (control?.measured_at) {
        status.textContent +=
          " | Laatste controle: " +
          new Date(control.measured_at).toLocaleString(
            "nl-NL",
            { timeZone: "Europe/Amsterdam" }
          );
      }

      const measurementTime = control?.measured_at
        ? Date.parse(control.measured_at)
        : NaN;

      const age = Date.now() - measurementTime;

      if (!control?.measured_at) {
        overall.textContent =
          "Nog geen softwaremetingen beschikbaar. " +
          "Onderhoudsstatus onbekend.";

        overall.style.color = "#4b5563";

      } else if (
        !Number.isFinite(age) ||
        age < -300000 ||
        age > 36 * 3600000
      ) {
        overall.textContent =
          "De meting is verouderd of de meetdatum is ongeldig. " +
          "Herstel de automatische controle.";

        overall.style.color = "#9a3412";

      } else if (!control?.complete) {
        overall.textContent =
          "Controle onvolledig. " +
          "Bestaande onderhoudsacties blijven behouden.";

        overall.style.color = "#9a3412";

      } else if (actions.length === 0) {
        overall.textContent = "Geen actie noodzakelijk";
        overall.style.color = "#166534";

      } else {
        const first = actions[0];

        overall.textContent =
          "Hoogste actuele prioriteit: " +
          (view.labels[first.priority] || "Onbekend");

        overall.style.color =
          view.colors[first.priority] ||
          view.colors.unknown;
      }

      for (const action of actions) {
        const row = document.createElement("tr");

        priorityCell(row, action.priority);

        cell(row, action.subject);
        cell(row, action.finding);

        cell(
          row,
          recommendationWithDeadline(action)
        );

        cell(row, statuses[action.status] || "Onbekend");

        const td = cell(row, "");

        if (profile.role === "admin") {
          const button = document.createElement("button");

          button.type = "button";
          button.textContent = "Beoordelen";

          button.addEventListener("click", () =>
            openReview(action)
          );

          td.appendChild(button);

        } else {
          td.textContent = "Alleen administrator";
        }

        table.appendChild(row);
      }

    } catch {
      status.textContent =
        "Actielijst niet beschikbaar.";

      overall.textContent =
        "Onderhoudsstatus onbekend.";
    }
  }

  async function init() {
    const status = byId("maintenance-status");

    if (!status) return;

    try {
      const session =
        await window.authHelpers.getCurrentSession();

      profile =
        await window.authHelpers.getCurrentProfile();

      if (
        !session?.access_token ||
        profile?.status !== "active" ||
        !["admin","contentmanager"].includes(profile.role)
      ) {
        throw new Error("Onvoldoende rechten");
      }

      client = window.authHelpers.ensureSupabaseClient();

      byId("maintenance-review-cancel")
        .addEventListener("click", () => {
          byId("maintenance-dialog").close();
        });

      byId("maintenance-review-form")
        .addEventListener("submit", async event => {
          event.preventDefault();

          const button =
            event.currentTarget.querySelector(
              'button[type="submit"]'
            );

          if (button.disabled || !selectedAction) return;

          button.disabled = true;

          const message = byId(
            "maintenance-review-message"
          );

          try {
            const decision =
              byId("maintenance-review-status").value;

            const date =
              byId("maintenance-review-date").value;

            const reason =
              byId("maintenance-rationale").value.trim();

            if (
              decision === "deferred" &&
              !date
            ) {
              throw new Error(
                "Herbeoordelingsdatum is verplicht."
              );
            }

            await rpc("review_maintenance_action", {
              p_action_key: selectedAction.action_key,
              p_expected_fingerprint:
                selectedAction.fingerprint,
              p_status: decision,
              p_rationale: reason,
              p_review_after:
                decision === "deferred"
                  ? new Date(date + "T12:00:00")
                      .toISOString()
                  : null
            });

            byId("maintenance-dialog").close();

            await render();

          } catch (error) {
            message.textContent =
              error.message ||
              "Besluit kon niet worden opgeslagen.";
          } finally {
            button.disabled = false;
          }
        });

      await render();

    } catch {
      status.textContent =
        "Geen toegang tot onderhoudsrapportage.";
    }
  }

  window.softwareMaintenance = { init };
})();
