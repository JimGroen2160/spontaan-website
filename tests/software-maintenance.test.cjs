const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const {
  updateAdvice,
  collectAudit
} = require("../scripts/software-maintenance.cjs");

const sql = fs.readFileSync(
  "supabase/migrations/20261211140000_software_maintenance.sql",
  "utf8"
);

const workflow = fs.readFileSync(
  ".github/workflows/software-maintenance.yml",
  "utf8"
);

const ui = fs.readFileSync(
  "admin/software-maintenance.js",
  "utf8"
);

test("Ontbrekende versies zijn geen actuele versies", () => {
  assert.equal(
    updateAdvice("1.0.0", null),
    "Controle onvolledig"
  );
});

test("Gelijke versies worden als actueel weergegeven", () => {
  assert.equal(
    updateAdvice("1.0.0", "1.0.0"),
    "Actueel"
  );
});

test("Major-updates vereisen compatibiliteitsbeoordeling", () => {
  assert.match(
    updateAdvice("6.28.0", "7.0.0"),
    /compatibiliteit/
  );
});

test("Reguliere updates worden niet automatisch toegepast", () => {
  assert.match(
    updateAdvice("1.0.0", "1.1.0"),
    /onderhoud beoordelen/
  );
});

test("Mislukte audits geven geen fictieve nulmeting", () => {
  const audit = collectAudit(
    { error: true, data: null },
    "Studio"
  );

  assert.equal(audit.status, "unavailable");
  assert.equal(audit.counts, null);
});

test("Werkelijke nulmeting blijft behouden", () => {
  const audit = collectAudit({
    error: false,
    data: {
      metadata: {
        vulnerabilities: { total: 0 }
      },
      vulnerabilities: {}
    }
  }, "Website");

  assert.equal(audit.status, "measured");
  assert.equal(audit.counts.total, 0);
});

test("Server-side managerautorisatie vereist", () => {
  assert.match(
    sql,
    /is_current_user_manager\(\) is not true/
  );

  assert.match(sql, /enable row level security/);
});

test("Afzonderlijk onderhoudstoken vereist", () => {
  assert.match(
    sql,
    /'maintenance', p_token/
  );

  assert.match(
    workflow,
    /SPONTAAN_MAINTENANCE_TOKEN/
  );

  assert.doesNotMatch(
    workflow,
    /SERVICE_ROLE|SUPABASE_ACCESS_TOKEN/
  );
});

test("Dagelijkse workflow uitsluitend op main", () => {
  assert.match(workflow, /35 5 \* \* \*/);
  assert.match(workflow, /refs\/heads\/main/);
});

test("Geen automatische installatie of audit fix", () => {
  assert.doesNotMatch(
    workflow,
    /npm (install|update|ci|audit fix)/
  );
});

test("Rapportage gebruikt geen onveilige HTML-injectie", () => {
  assert.doesNotMatch(ui, /innerHTML/);
  assert.match(ui, /textContent/);
});

test("Ontbrekende metingen zijn zichtbaar", () => {
  assert.match(ui, /Nog geen softwaremetingen/);
  assert.match(ui, /Controle onvolledig/);
  assert.match(ui, /meting is verouderd/);
});
