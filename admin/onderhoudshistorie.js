(function () {
  "use strict";

  let offset = 0;
  let client = null;
  let loading = false;

  const pageSize = 20;
  const byId = id => document.getElementById(id);

  const priorities = {
    red: "\u{1F534} Kritiek",
    orange: "\u{1F7E0} Hoog",
    yellow: "\u{1F7E1} Middel",
    green: "\u{1F7E2} Laag",
    unknown: "\u26AA Onbekend"
  };

  const statuses = {
    resolved: "Opgelost",
    not_applicable: "Niet van toepassing",
    deferred: "Uitgesteld",
    open: "Openstaand",
    in_progress: "In behandeling"
  };

  function cell(row, value) {
    const td = document.createElement("td");
    td.textContent = String(value ?? "Niet vastgelegd");
    row.appendChild(td);
  }

  function date(value) {
    if (!value) return null;

    const parsed = new Date(value);

    return Number.isFinite(parsed.getTime())
      ? parsed.toISOString()
      : null;
  }

  async function load() {
    if (loading) return;

    loading = true;

    byId("history-prev").disabled = true;
    byId("history-next").disabled = true;
    byId("history-status").textContent = "Historie wordt geladen.";

    try {
      const start = byId("history-from").value;
      const end = byId("history-to").value;

      if (start && end && start > end) {
        throw new Error("Ongeldige periode");
      }

      const endExclusive = end
        ? new Date(Date.parse(end) + 86400000).toISOString()
        : null;

      const { data, error } = await client.rpc(
        "get_maintenance_history",
        {
          p_offset: offset,
          p_from: date(start),
          p_to: endExclusive,
          p_priority: byId("history-priority").value || null,
          p_status: byId("history-state").value || null,
          p_search: byId("history-search").value.trim() || null
        }
      );

      if (error || !Array.isArray(data)) {
        throw new Error("Historie niet beschikbaar");
      }

      const tbody = byId("history-rows");
      tbody.replaceChildren();

      for (const event of data) {
        const row = document.createElement("tr");
        const item = event.snapshot || {};

        cell(
          row,
          new Date(event.recorded_at)
            .toLocaleString("nl-NL")
        );

        cell(row, item.subject);
        cell(row, priorities[item.priority] || priorities.unknown);
        cell(row, statuses[item.status] || "Onbekend");

        cell(
          row,
          [
            item.rationale,
            item.verified_at
              ? "Verificatie: " +
                new Date(item.verified_at).toLocaleString("nl-NL")
              : null
          ].filter(Boolean).join(" | ") || "Niet vastgelegd"
        );

        tbody.appendChild(row);
      }

      byId("history-status").textContent =
        data.length
          ? "Onderhoudshistorie beschikbaar."
          : "Geen historische records voor deze selectie.";

      byId("history-page").textContent =
        "Pagina " + (Math.floor(offset / pageSize) + 1);

      byId("history-prev").disabled = offset === 0;
      byId("history-next").disabled = data.length < pageSize;

    } catch {
      byId("history-rows").replaceChildren();

      byId("history-status").textContent =
        "Historie niet beschikbaar of ongeldige selectie.";

      byId("history-prev").disabled = offset === 0;

    } finally {
      loading = false;
    }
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
        !["admin", "contentmanager"].includes(profile.role)
      ) {
        throw new Error("Onvoldoende rechten");
      }

      client = window.authHelpers.ensureSupabaseClient();

      byId("history-content").hidden = false;

      byId("history-filter").addEventListener(
        "submit",
        event => {
          event.preventDefault();
          if (loading) return;
          offset = 0;
          load();
        }
      );

      byId("history-prev").addEventListener("click", () => {
        if (loading) return;
        offset = Math.max(0, offset - pageSize);
        load();
      });

      byId("history-next").addEventListener("click", () => {
        if (loading) return;
        offset += pageSize;
        load();
      });

      await load();

    } catch {
      byId("history-content").hidden = true;

      byId("history-status").textContent =
        "Je hebt geen toegang tot deze rapportage.";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
