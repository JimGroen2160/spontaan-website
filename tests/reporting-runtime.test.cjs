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
  class FixedDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : ["2027-04-02T10:00:00Z"]));
    }
    static now() {
      return Date.parse("2027-04-02T10:00:00Z");
    }
  }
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
    Date: FixedDate
  });

  const exports = source.match(
    /window\.rapportage\s*=\s*\{[^}]*\};/g
  );

  assert.equal(exports?.length, 1);
  const anchor = exports[0];

  assert.ok(source.includes(anchor));

  vm.runInContext(
    source.replace(anchor, `
      window.rapportage = {
        init, getStatus, validateData,
        renderVisitorsKpi,
        renderVisitorsChart,
        renderTrendSummary,
        renderTrend,
        renderStatus,
        renderMeta,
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
    "\u2013 (beschikbare tellingen)"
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
    "50 (beschikbare tellingen)"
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
    /Geen betrouwbare maandvergelijking: onvolledige periode of ontbrekende gegevens/
  );
});

test("Geen misleidend percentage bij stijging vanaf nul", () => {
  const { api, elements } = load();

  const rows = [
    measurement("2027-01", 0),
    measurement("2027-02", 25)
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
test("Een enkele meting bewijst geen trend of dip", () => {
  const { api, elements } = load();
  const rows = [{
    ...measurement("2026-12", 2),
    performance: 72,
    accessibility: 100,
    bestPractices: 96,
    seo: 91
  }];

  api.renderTrendSummary(rows);

  const text = elements.get("rapportage-trend-samenvatting-lijst").innerHTML;

  assert.match(text, /onvoldoende gegevens voor een trend/);
  assert.match(text, /72/);
  assert.ok(!/dip|blijft/i.test(text));
});

test("Trend vergelijkt werkelijke beschikbare meetperioden", () => {
  const { api, elements } = load();

  api.renderTrendSummary([
    {...measurement("2026-12", 2), performance: 72},
    {...measurement("2027-01", 4), performance: 92}
  ]);

  const text = elements.get("rapportage-trend-samenvatting-lijst").innerHTML;
  assert.match(text, /20 punten hoger/);
});

test("Enkele meetperiode heeft duidelijke grafiektoelichting", () => {
  const { api, elements } = load();

  api.renderTrend([
    {...measurement("2026-12", 2), performance: 72}
  ]);

  assert.match(
    elements.get("rapportage-trendgrafiek").innerHTML,
    /Een trend kan nog niet worden vastgesteld/
  );
});

test("Algemene status benoemt alleen afwijkende indicatoren", () => {
  const { api, elements } = load();

  const row = {
    ...measurement("2026-12", 2),
    performance: 72,
    accessibility: 100,
    bestPractices: 96,
    seo: 91
  };

  api.renderStatus([row], row);

  const text = elements.get("rapportage-status-uitleg").textContent;
  assert.match(text, /3 van de 4/);
  assert.match(text, /Aandacht nodig voor: Snelheid/);
});

test("Ophaaltijd wordt niet gepresenteerd als meettijd", () => {
  const { api, elements } = load();

  const row = measurement("2026-12", 2);

  api.setData({
    updatedAt: "2026-12-09T10:23:00Z",
    measurements: [row]
  });

  api.renderMeta(row, [row]);

  assert.match(
    elements.get("rapportage-laatste-meting").textContent,
    /Rapportage opgehaald op/
  );
});
