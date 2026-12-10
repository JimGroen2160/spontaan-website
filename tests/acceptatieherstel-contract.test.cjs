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
