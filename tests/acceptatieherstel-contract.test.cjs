const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

const source = fs.readFileSync(
  path.join(root, "supabase/functions/create-member/index.ts"),
  "utf8"
);

test("optional phone has no null fallback", () => {
  assert.match(
    source,
    /phone:\s*normalizeString\(rawPayload\.phone\)\s*,/
  );
  assert.doesNotMatch(
    source,
    /phone:\s*normalizeString\(rawPayload\.phone\)\s*\|\|\s*null/
  );
});

test("profile insert preserves normalized phone", () => {
  assert.match(source, /phone:\s*payload\.phone/);
});

test("selected role remains preserved", () => {
  assert.match(source, /role:\s*requestedRole/);
});

test("profile remains pending after invitation", () => {
  assert.match(source, /status:\s*"pending"/);
});

test("account rollback remains available", () => {
  assert.match(
    source,
    /adminClient\.auth\.admin\.deleteUser\(invitedUserId\)/
  );
});

const resetSource = fs.readFileSync(
  path.join(root, "leden/reset-wachtwoord.html"),
  "utf8"
);

const activationSource = fs.readFileSync(
  path.join(root, "leden/activeren.html"),
  "utf8"
);

test("password reset requires at least 15 characters", () => {
  assert.match(
    resetSource,
    /newPassword\.length\s*<\s*15\b/
  );
});

test("old eight-character password rule is removed", () => {
  assert.doesNotMatch(
    resetSource,
    /newPassword\.length\s*<\s*8\b/
  );
  assert.doesNotMatch(
    resetSource,
    /minlength\s*=\s*["']8["']/i
  );
  assert.doesNotMatch(
    resetSource,
    /\b8\s*(tekens|karakters|characters)\b/i
  );
});

test("activation retains both 15-character password fields", () => {
  const matches = activationSource.match(
    /minlength\s*=\s*["']15["']/gi
  ) || [];
  assert.ok(matches.length >= 2);
});

test("recovery email retains the proven confirmation URL", () => {
  const html = fs.readFileSync(
    path.join(root, "supabase/templates/recovery.html"),
    "utf8"
  );
  assert.ok(html.includes('href="{{ .ConfirmationURL }}"'));
  assert.ok(!html.includes("{{ .TokenHash }}"));
  assert.ok(html.includes('lang="nl"'));
});

test("recovery email follows Spontaan branding", () => {
  const html = fs.readFileSync(
    path.join(root, "supabase/templates/recovery.html"),
    "utf8"
  );
  for (const value of [
    "spontaan-logo.png",
    "background:#51198a",
    "Stel mijn nieuwe wachtwoord in",
    "minimaal 15 tekens",
    "1 uur geldig",
    "font-weight:700",
    "text-decoration:underline",
    ">Beheerder</a>",
    "Dan kun je deze e-mail negeren."
  ]) {
    assert.ok(html.includes(value), value);
  }
});

test("reset password guidance and warning placement", () => {
  assert.ok(resetSource.includes('id="password-hint"'));
  assert.ok(resetSource.includes("Minimaal 15 tekens."));
  assert.ok(resetSource.includes("#fff4e5"));
  assert.ok(resetSource.includes('aria-live="polite"'));

  const form = resetSource.match(
    /<form id="reset-password-form"[\s\S]*?<\/form>/
  );

  assert.ok(form);
  assert.ok(form[0].includes('id="message"'));
});

const mailDir = path.join(root, "supabase/templates");
const mailSettings = JSON.parse(
  fs.readFileSync(path.join(mailDir, "mail-settings.json"), "utf8")
);

test("mail configuration contains exactly eleven additional templates", () => {
  assert.equal(Object.keys(mailSettings.templates).length, 11);
  assert.ok(!mailSettings.templates.invite);
  assert.ok(!mailSettings.templates.recovery);
});

for (const [type, config] of Object.entries(mailSettings.templates)) {
  test("Dutch Spontaan mail template: " + type, () => {
    const html = fs.readFileSync(
      path.join(mailDir, config.file), "utf8"
    );

    assert.ok(config.subject.startsWith("Spontaan - "));
    assert.ok(html.includes('lang="nl"'));
    assert.ok(html.includes("spontaan-logo.png"));
    assert.ok(html.includes("#51198a"));
    assert.ok(html.includes("font-weight:700"));
    assert.ok(html.includes("text-decoration:underline"));
    assert.ok(html.includes(">Beheerder</a>"));
    assert.ok(html.includes("Zanggroep Spontaan"));

    const variables = [...new Set(
      html.match(/\{\{[^}]+\}\}/g) || []
    )].sort();

    assert.deepEqual(
      variables,
      [...config.requiredVariables].sort()
    );

    if (type.endsWith("_notification")) {
      assert.ok(html.includes("#fff4e5"));
      assert.ok(!html.includes("{{ .ConfirmationURL }}"));
      assert.ok(!html.includes("{{ .Token }}"));
    }

    if (["confirmation", "email_change", "magic_link"].includes(type)) {
      assert.ok(html.includes('href="{{ .ConfirmationURL }}"'));
    }
  });
}

test("only password and email change notifications are enabled by manifest", () => {
  assert.deepEqual(
    [...mailSettings.enableNotifications].sort(),
    ["email_changed", "password_changed"]
  );
});
