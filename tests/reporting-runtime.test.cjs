const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");

const source = fs.readFileSync(
  path.join(process.cwd(), "admin", "rapportage.js"),
  "utf8"
);

function load() {
  const elements = new Map();

  const context = vm.createContext({
    window: {},
    document: {
      getElementById(id) {
        if (!elements.has(id)) {
          elements.set(id, {
            textContent: "",
            dataset: {},
            innerHTML: "",
            setAttribute() {}
          });
        }
        return elements.get(id);
      }
    },
    console,
    Intl,
    Date
  });

  const anchor =
    "  window.rapportage = { init, getStatus, validateData };";

  assert.ok(source.includes(anchor));

  vm.runInContext(
    source.replace(anchor, `
      window.rapportage = {
        init, getStatus, validateData,
        renderVisitorsKpi,
        renderVisitorsChart,
        formatNumber,
        setData(data) {
          rapportageData = validateData(data);
        }
      };
    `),
    context
  );

  return { api: context.window.rapportage, elements };
}

function measurement(period, visitors) {
  return {
    period,
    visitors,
    performance: null,
    accessibility: null,
    bestPractices: null,
    seo: null
  };
}

test("Lege rapportage is geldig", () => {
  const { api } = load();
  assert.equal(
    api.validateData({ measurements: [] }).measurements.length,
    0
  );
});

test("Ontbrekende bezoekersmeting blijft null", () => {
  const { api } = load();
  const data = api.validateData({
    measurements: [measurement("2026-12", null)]
  });
  assert.equal(data.measurements[0].visitors, null);
  assert.equal(api.formatNumber(null), "–");
});

test("Werkelijke nulmeting blijft nul", () => {
  const { api } = load();
  const data = api.validateData({
    measurements: [measurement("2026-12", 0)]
  });
  assert.equal(data.measurements[0].visitors, 0);
  assert.equal(api.formatNumber(0), "0");
});

test("Negatieve en ongeldige meetwaarden worden geweigerd", () => {
  const { api } = load();

  for (const value of [-1, 1.5, "12", NaN, undefined]) {
    assert.throws(() => api.validateData({
      measurements: [measurement("2026-12", value)]
    }));
  }
});

test("KPI toont geen fictieve nul bij ontbrekende gegevens", () => {
  const { api, elements } = load();
  const rows = [measurement("2026-12", null)];

  api.setData({ measurements: rows });
  api.renderVisitorsKpi(rows, rows[0]);

  assert.equal(
    elements.get("rapportage-bezoekers-kpi").textContent,
    "–"
  );
});

test("KPI telt uitsluitend werkelijke metingen op", () => {
  const { api, elements } = load();

  const rows = [
    measurement("2026-12", null),
    measurement("2027-01", 20),
    measurement("2027-02", 30)
  ];

  api.setData({ measurements: rows });
  api.renderVisitorsKpi(rows, rows[2]);

  assert.equal(
    elements.get("rapportage-bezoekers-kpi").textContent,
    "50"
  );
});

test("Geen vergelijking wanneer vorige meting ontbreekt", () => {
  const { api, elements } = load();

  const rows = [
    measurement("2026-12", null),
    measurement("2027-01", 25)
  ];

  api.setData({ measurements: rows });
  api.renderVisitorsKpi(rows, rows[1]);

  assert.match(
    elements.get("rapportage-bezoekers-kpi-vergelijking").textContent,
    /Geen volledige vergelijking/
  );
});

test("Geen misleidend percentage bij stijging vanaf nul", () => {
  const { api, elements } = load();

  const rows = [
    measurement("2026-12", 0),
    measurement("2027-01", 25)
  ];

  api.setData({ measurements: rows });
  api.renderVisitorsKpi(rows, rows[1]);

  const result =
    elements.get("rapportage-bezoekers-kpi-vergelijking").textContent;

  assert.match(result, /25 meer/);
  assert.ok(!result.includes("%"));
});

test("Grafiek toont geen fictieve balk voor ontbrekende meting", () => {
  const { api, elements } = load();

  const rows = [
    measurement("2026-12", null),
    measurement("2027-01", 25)
  ];

  api.setData({ measurements: rows });
  api.renderVisitorsChart(rows, rows[1]);

  const graph =
    elements.get("rapportage-bezoekers-grafiek").innerHTML;

  assert.ok(graph.includes("–"));
  assert.equal(
    (graph.match(/class="rapportage-bezoekers-balk"/g) || []).length,
    1
  );
  assert.ok(!graph.includes("NaN"));
});

test("SQL behoudt ontbrekende bezoekersgegevens als null", () => {
  const sql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261208171000_production_reporting.sql"
    ),
    "utf8"
  );

  assert.ok(sql.includes("'visitors', v.visitors,"));
  assert.ok(!sql.includes("coalesce(v.visitors, 0)"));
});

test("Rapportage gebruikt de bestaande Supabase-client", () => {
  assert.ok(source.includes(
    "window.authHelpers.ensureSupabaseClient()"
  ));

  assert.ok(source.includes('client.rpc('));
  assert.ok(!source.includes("const configResponse"));
});