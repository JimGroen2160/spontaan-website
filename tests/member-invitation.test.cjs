const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(
  "leden/activeren.js", "utf8"
);

function setup(options = {}) {
  const elements = new Map();
  const calls = [];
  let destination = null;

  const profile = {
    auth_user_id: "invited",
    role: options.role || "member",
    status: options.status || "pending"
  };

  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        value: "",
        textContent: "",
        hidden: true,
        disabled: false,
        listeners: {},
        addEventListener(name, fn) {
          this.listeners[name] = fn;
        }
      });
    }

    return elements.get(id);
  }

  const user = {
    id: "invited",
    email: "lid@example.invalid"
  };

  const session = {
    user,
    access_token: "synthetic-access",
    refresh_token: "synthetic-refresh"
  };

  const client = {
    auth: {
      async verifyOtp() {
        calls.push("verify");

        if (options.expired) {
          return { error: { message: "expired" } };
        }

        return { data: { user, session } };
      },

      async getUser() {
        return {
          data: {
            user: options.wrongIdentity
              ? { id: "other" }
              : user
          }
        };
      },

      async updateUser() {
        calls.push("password");

        return options.passwordError
          ? { error: { message: "password" } }
          : { data: { user } };
      },

      async getSession() {
        return { data: { session } };
      }
    },

    from() {
      return {
        select() { return this; },
        eq() { return this; },
        async single() {
          return { data: { ...profile } };
        }
      };
    },

    async rpc(name) {
      assert.equal(name, "activate_current_user_profile");

      calls.push("activate");

      profile.status = "active";

      return { data: { ...profile } };
    }
  };

  const context = {
    URLSearchParams,

    location: {
      hash: options.hash ??
        "#token_hash=test&type=invite&email=lid%40example.invalid",

      pathname: "/leden/activeren.html",

      replace(value) {
        destination = value;
      }
    },

    history: {
      replaceState() {}
    },

    document: {
      getElementById: element,

      createElement() {
        return {};
      },

      head: {
        appendChild(script) {
          script.onload();
        }
      }
    },

    window: {
      supabase: {
        createClient(url, key, settings) {
          assert.equal(settings.auth.persistSession, false);
          return client;
        }
      },

      authHelpers: {
        supabaseUrl: "https://example.invalid",
        supabaseKey: "synthetic",

        ensureSupabaseClient() {
          return {
            auth: {
              async setSession() {
                calls.push("login");
                return { data: { user, session } };
              }
            }
          };
        }
      }
    },

    sessionStorage: {
      setItem() {}
    }
  };

  vm.runInNewContext(source, context);

  async function submit(
    password = "Een lange testzin",
    confirmation = password
  ) {
    element("activation-password").value = password;
    element("activation-confirmation").value = confirmation;

    await element("activation-form")
      .listeners.submit({ preventDefault() {} });
  }

  return {
    calls,
    element,
    submit,
    destination: () => destination
  };
}

for (const role of ["member", "contentmanager", "admin"]) {
  test("Uitnodigingsactivering: " + role, async () => {
    const s = setup({ role });

    assert.equal(s.calls.length, 0);

    await s.submit();

    assert.deepEqual(s.calls, [
      "verify", "password", "activate", "login"
    ]);

    assert.equal(s.destination(), "dashboard.html");
  });
}

test("Ongeldige link start geen activering", () => {
  const s = setup({ hash: "" });

  assert.equal(s.element("activation-form").hidden, true);
  assert.equal(s.calls.length, 0);
});

test("Verlopen link wijzigt geen wachtwoord", async () => {
  const s = setup({ expired: true });

  await s.submit();

  assert.deepEqual(s.calls, ["verify"]);
  assert.equal(s.destination(), null);
});

test("Verschillende wachtwoorden worden geweigerd", async () => {
  const s = setup();

  await s.submit("Een lange testzin", "Andere testzin");

  assert.equal(s.calls.length, 0);
});

test("Te kort wachtwoord wordt geweigerd", async () => {
  const s = setup();

  await s.submit("Kort");

  assert.equal(s.calls.length, 0);
});

test("Verkeerde identiteit kan niets wijzigen", async () => {
  const s = setup({ wrongIdentity: true });

  await s.submit();

  assert.deepEqual(s.calls, ["verify"]);
  assert.equal(s.destination(), null);
});

test("Inactief profiel blijft beschermd", async () => {
  const s = setup({ status: "inactive" });

  await s.submit();

  assert.deepEqual(s.calls, ["verify"]);
});

test("Actief profiel krijgt geen nieuw wachtwoord", async () => {
  const s = setup({ status: "active" });

  await s.submit();

  assert.deepEqual(s.calls, ["verify"]);
});

test("Mislukte wachtwoordinstelling activeert niet", async () => {
  const s = setup({ passwordError: true });

  await s.submit();

  assert.deepEqual(s.calls, ["verify", "password"]);
  assert.equal(s.destination(), null);
});

test("Persoonlijke uitnodiging bevat juiste instructies", () => {
  const html = fs.readFileSync(
    "supabase/templates/invite.html", "utf8"
  );

  assert.ok(html.includes("{{ .Data.full_name }}"));
  assert.ok(html.includes("{{ .TokenHash }}"));
  assert.ok(html.includes("Activeer mijn account"));
  assert.ok(html.includes("Je hoeft hiervoor nog niet in te loggen"));
});

test("Beheerder is een herkenbare aanklikbare contactlink", () => {
  for (const file of [
    "leden/activeren.html",
    "supabase/templates/invite.html"
  ]) {
    const html = fs.readFileSync(file, "utf8");

    assert.match(html, /href="mailto:jim\.groen14@gmail\.com\?subject=/);
    assert.ok(html.includes("color:#51198a"));
    assert.ok(html.includes("font-weight:700"));
    assert.ok(html.includes("text-decoration:underline"));
    assert.ok(html.includes(">Beheerder</a>"));
  }
});

test("Verborgen activeringsformulier blijft onzichtbaar", () => {
  const html = fs.readFileSync("leden/activeren.html", "utf8");

  assert.ok(html.includes("#activation-form[hidden]"));
  assert.ok(html.includes("display: none !important"));

  const s = setup({ hash: "" });

  assert.equal(s.element("activation-form").hidden, true);
});


test("Rechtstreeks openen toont uitnodiging nodig", () => {
  const s = setup({ hash: "" });

  assert.equal(s.element("activation-form").hidden, true);
  assert.equal(s.element("instruction").hidden, true);
  assert.equal(s.element("activation-message").hidden, false);
  assert.match(
    s.element("activation-message").textContent,
    /Je hebt een uitnodiging nodig/
  );
});

test("Ongeldig uitnodigingstype verbergt formulier", () => {
  const s = setup({
    hash: "#token_hash=test&type=recovery"
  });

  assert.equal(s.element("activation-form").hidden, true);
  assert.match(
    s.element("activation-message").textContent,
    /niet geldig/
  );
});

test("Geldige linkstructuur toont geen foutmelding", () => {
  const s = setup();

  assert.equal(s.element("activation-form").hidden, false);
  assert.equal(s.element("instruction").hidden, false);
  assert.equal(s.element("activation-message").hidden, true);
});

test("Verlopen uitnodiging verbergt wachtwoordformulier", async () => {
  const s = setup({ expired: true });

  await s.submit();

  assert.equal(s.element("activation-form").hidden, true);
  assert.equal(s.element("instruction").hidden, true);
  assert.equal(s.element("activation-password").value, "");
  assert.equal(s.element("activation-confirmation").value, "");
  assert.match(
    s.element("activation-message").textContent,
    /verlopen of al gebruikt/
  );
  assert.deepEqual(s.calls, ["verify"]);
});

test("Bestaand Spontaan-logo en waarschuwingsstijl behouden", () => {
  const html = fs.readFileSync("leden/activeren.html", "utf8");

  assert.ok(html.includes("../images/spontaan-logo.png"));
  assert.ok(html.includes("#fff4e5"));
  assert.ok(html.includes("#activation-message[hidden]"));
  assert.equal(
    (html.match(/<img\b/g) || []).length,
    1
  );
});
