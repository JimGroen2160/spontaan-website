import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(path, "utf8");

const html = read("admin/index.html");
const js = read("admin/ledenbeheer.js");
const create = read("supabase/functions/create-member/index.ts");
const resend = read("supabase/functions/resend-member-invite/index.ts");
const migration = read(
  "supabase/migrations/20261208170000_extended_member_management.sql"
);
const report = read("admin/rapportage.js");
const nav = read("components/nav.html");

test("Rolkeuze aanwezig bij uitnodigen", () => {
  assert.match(html, /<select id="create_role"/);
});

test("Rolkeuze aanwezig bij bewerken", () => {
  assert.match(html, /<select id="edit_role"/);
});

test("Lid is standaardrol", () => {
  assert.match(
    html,
    /<select id="create_role"[^>]*>\s*<option value="member">/
  );
});

test("Rol wordt verwerkt", () => {
  assert.match(js, /role: data.role/);
});

test("Eigen account wordt beschermd", () => {
  assert.match(js, /Je kunt je eigen rol niet wijzigen/);
});

test("Beheeraccount wordt beschermd", () => {
  assert.match(js, /Een beheerdersaccount is beschermd/);
});

test("Profielmutaties controleren aantal gewijzigde records", () => {
  assert.equal(
    [...js.matchAll(/updatedProfiles\?\.length !== 1/g)].length,
    2
  );
});

test("Uitnodigingsfuncties verifieren JWT bij Auth", () => {
  assert.match(create, /auth\.getUser\(accessToken\)/);
  assert.match(resend, /auth\.getUser\(accessToken\)/);
});

test("Uitnodiging slaat geselecteerde rol op", () => {
  assert.match(create, /role: requestedRole/);
  assert.match(create, /allowedRoles\.includes\(requestedRole\)/);
});

test("Database bevat beheerdersbescherming", () => {
  assert.match(
    migration,
    /old\.role = 'admin' or new\.role = 'admin'/
  );
});

test("Navigatie bevat ledenlogin", () => {
  assert.match(nav, /href="\/leden\/login\.html"/);
});

test("Rapportage gebruikt geen demo-URL", () => {
  assert.doesNotMatch(report, /rapportage-demo\.json/);
  assert.match(report, /rapportage-productie\.json/);
});

test("Rapportage ondersteunt lege meetreeks", () => {
  assert.match(report, /renderEmptyReport\(\)/);
  assert.doesNotMatch(
    report,
    /rawData\.measurements\.length === 0/
  );
});

test("Geen fictieve productiemetingen", () => {
  const data = JSON.parse(read("data/rapportage-productie.json"));
  assert.equal(data.source, "production");
  assert.equal(data.measurementStart, "2026-12-08");
  assert.equal(data.measurements.length, 0);
});

const reportingMigration = read(
  "supabase/migrations/20261208171000_production_reporting.sql"
);

const tracker = read("js/website-visits.js");
const endpoint = read("api/website-visit.js");

test("Rapportage leest beveiligde databasegegevens", () => {
  assert.match(report, /client\.rpc\s*\(\s*["']get_website_report["']\s*\)/);
  assert.match(reportingMigration, /is_current_user_manager\(\)/);
});

test("Anonieme bezoekers kunnen rapportage niet uitlezen", () => {
  assert.match(
    reportingMigration,
    /revoke all on function public\.get_website_report\(\)[\s\S]*?from public, anon, authenticated/
  );
});

test("Anonieme databasewrites zijn geblokkeerd", () => {
  assert.match(
    reportingMigration,
    /grant execute on function public\.record_website_visit\(\)\s*to service_role/
  );

  assert.doesNotMatch(
    reportingMigration,
    /grant execute on function public\.record_website_visit\(\)\s*to anon/
  );
});

test("Bezoekregistratie gebruikt serverendpoint", () => {
  assert.match(tracker, /\/api\/website-visit/);
  assert.doesNotMatch(tracker, /sb_secret_/);
  assert.match(endpoint, /SPONTAAN_VISIT_TOKEN/);
  assert.match(endpoint, /SPONTAAN_REPORTING_PUBLIC_KEY/);
  assert.doesNotMatch(endpoint, /sb_secret_|SPONTAAN_REPORTING_KEY/);
  assert.match(endpoint, /rpc\/submit_website_visit/);
});

test("Bezoekregistratie gebruikt geen permanente browseridentificatie", () => {
  assert.doesNotMatch(
    tracker,
    /document\.cookie|localStorage|sessionStorage/
  );
});

test("Interne paginas en geautomatiseerde tests worden niet geteld", () => {
  assert.match(tracker, /admin\|leden\|studio/);
  assert.match(tracker, /navigator\.webdriver/);
});

test("Lighthouse heeft een automatische planning", () => {
  const workflow = read(
    ".github/workflows/production-lighthouse.yml"
  );

  assert.match(workflow, /schedule:/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /https:\/\/spontaan-angerlo\.nl\//);
  assert.match(workflow, /store-production-lighthouse\.mjs/);
});

test("Rapportagegegevens hebben RLS", () => {
  assert.match(
    reportingMigration,
    /website_daily_visits\s+enable row level security/
  );

  assert.match(
    reportingMigration,
    /website_quality_measurements\s+enable row level security/
  );
});

const deleteMember = read(
  "supabase/functions/delete-member/index.ts"
);

test("Ledenverwijdering verifieert de gebruikersidentiteit", () => {
  assert.match(deleteMember, /auth\.getUser\(/);
});

test("Alleen actieve managers mogen leden verwijderen", () => {
  assert.match(deleteMember, /actor\.status !== "active"/);
  assert.match(
    deleteMember,
    /\["admin", "contentmanager"\]\.includes\(actor\.role\)/
  );
});

test("Eigen account en beheeraccounts worden beschermd", () => {
  assert.match(
    deleteMember,
    /target\.auth_user_id === identity\.user\.id/
  );
  assert.match(deleteMember, /target\.role === "admin"/);
});

test("Verwijderen gebruikt de Auth Admin API", () => {
  assert.match(deleteMember, /auth\.admin\.deleteUser\(/);
});

test("Account wordt eerst gedeactiveerd", () => {
  assert.ok(
    deleteMember.indexOf('status: "inactive"') <
    deleteMember.indexOf("auth.admin.deleteUser")
  );
});

test("Verwijderen vereist expliciete gebruikersbevestiging", () => {
  assert.match(js, /window\.confirm\(/);
  assert.match(js, /data-delete-profile-id/);
});

test("Frontend gebruikt geen service-role sleutel", () => {
  assert.doesNotMatch(
    js,
    /SUPABASE_SERVICE_ROLE_KEY|sb_secret_/
  );
});

test("Rapportage heeft geen hardcoded productiedatabase", () => {
  assert.doesNotMatch(
    report,
    /wqtpngqematpnswetxxj/
  );
});
test("Rapportagetokens zijn gescheiden en standaard gesloten", () => {
  const store = read("scripts/store-production-lighthouse.mjs");

  assert.match(store, /SPONTAAN_LIGHTHOUSE_TOKEN/);
  assert.doesNotMatch(store, /sb_secret_|SPONTAAN_REPORTING_KEY/);

  assert.match(
    reportingMigration,
    /valid_token\(\s*'visits', p_token/
  );

  assert.match(
    reportingMigration,
    /valid_token\(\s*'lighthouse', p_token/
  );

  assert.match(
    reportingMigration,
    /sha256\(convert_to\(p_token, 'UTF8'\)\)/
  );

  assert.doesNotMatch(
    reportingMigration,
    /insert into spontaan_reporting_private\.credentials/i
  );
});

test("Bezoekersbegrenzing vindt centraal plaats", () => {
  assert.match(
    reportingMigration,
    /visit_limit\.accepted < 120/
  );
});

test("Lighthouse gebruikt uitsluitend de beperkte RPC", () => {
  const store = read("scripts/store-production-lighthouse.mjs");

  assert.match(store, /rpc\/submit_website_quality/);
  assert.doesNotMatch(
    store,
    /rest\/v1\/website_quality_measurements/
  );
});

test("Productiemetingen starten uitsluitend vanaf main", () => {
  const workflow = read(
    ".github/workflows/production-lighthouse.yml"
  );

  assert.match(
    workflow,
    /if: github\.ref == 'refs\/heads\/main'/
  );
});