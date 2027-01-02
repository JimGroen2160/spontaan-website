"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { chromium, firefox, webkit } =
  require("@playwright/test");

const { assessRisk } =
  require("../scripts/software-risk.cjs");

const { buildActions } =
  require("../scripts/maintenance-actions.cjs");

const root = path.resolve(__dirname, "..");

function report() {
  const now = Date.parse("2026-12-17T10:00:00Z");

  const data = {
    runtimeMajor: 24,
    checkedAt: new Date(now).toISOString(),
    packages: [
      ["Website", "@types/node", "24.19.5", "26.6.12"],
      ["Website", "dotenv", "16.6.1", "18.0.10"],
      ["Website", "lighthouse", "13.8.0", "13.9.0"],
      ["Studio", "sanity", "6.28.2", "7.1.0"],
      ["Studio", "@sanity/vision", "6.28.2", "7.1.0"],
      ["Studio", "typescript", "5.9.3", "7.0.2"]
    ].map(([area, packageName, current, latest]) => ({
      area,
      package: packageName,
      current,
      latest,
      advice: "Major-versie beoordelen"
    })),
    audits: ["Website", "Studio"].map(area => ({
      area,
      status: "measured",
      counts: {
        total: 0,
        low: 0,
        moderate: 0,
        high: 0,
        critical: 0
      },
      vulnerabilities: []
    }))
  };

  data.risk = assessRisk(data, now);

  return data;
}

const viewScript = fs.readFileSync(
  path.join(root, "admin/software-maintenance-view.js"),
  "utf8"
);

const detailScript = fs.readFileSync(
  path.join(root, "admin/onderhoudsdetails.js"),
  "utf8"
);

const actionScript = fs.readFileSync(
  path.join(root, "admin/software-maintenance.js"),
  "utf8"
);

for (const [name, engine] of [
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit]
]) {

  test(name + " - version decisions", async () => {

    const browser = await engine.launch({
      headless: true
    });

    try {
      const page = await browser.newPage();

      const errors = [];

      page.on("pageerror", error =>
        errors.push(error.message)
      );

      const data = report();

      await page.route("https://maintenance.invalid/**",
        route => route.fulfill({
          contentType: "text/html",
          body: `
<!doctype html>
<html lang="nl">
<body>
<h1 id="details-title"></h1>
<p id="details-status"></p>
<table id="details-content" hidden>
<thead><tr id="details-head"></tr></thead>
<tbody id="details-rows"></tbody>
</table>
</body>
</html>`
        })
      );

      await page.route("**/*", route => {
        if (route.request().url().startsWith(
          "https://maintenance.invalid/"
        )) {
          return route.fallback();
        }

        return route.abort();
      });

      await page.goto(
        "https://maintenance.invalid/?view=versions"
      );

      await page.evaluate(data => {

        window.authHelpers = {
          getCurrentSession: async () => ({
            access_token: "synthetic-only"
          }),

          getCurrentProfile: async () => ({
            role: "admin",
            status: "active"
          }),

          ensureSupabaseClient: () => ({
            rpc: async () => ({
              data: { latest: data },
              error: null
            })
          })
        };

      }, data);

      await page.addScriptTag({
        content: viewScript
      });

      await page.addScriptTag({
        content: detailScript
      });

      await page.evaluate(() =>
        document.dispatchEvent(
          new Event("DOMContentLoaded")
        )
      );

      await page.waitForFunction(() =>
        document.querySelectorAll(
          "#details-rows tr"
        ).length === 6
      );

      const rows = await page.locator(
        "#details-rows tr"
      ).allTextContents();

      const types = rows.find(row =>
        row.includes("@types/node")
      );

      assert.match(types, /Node.js 24/);
      assert.match(types, /24.19.5/);
      assert.match(types, /26.6.12/);
      assert.match(types, /2027-03-31/);

      const studio = rows.find(row =>
        row.includes("sanity6.28.2")
      ) || rows.find(row =>
        row.includes("sanity") &&
        !row.includes("@sanity/vision")
      );

      assert.match(studio, /2027-01-31/);

      assert.equal(errors.length, 0);
    }
    finally {
      await browser.close();
    }
  });

  test(name + " - active actions and roles", async () => {

    const browser = await engine.launch({
      headless: true
    });

    try {
      const data = report();

      const actions = buildActions(data).map(
        action => ({
          ...action,
          status: "open",
        first_seen: "2026-12-17T07:00:00Z",
        assessment_started_at: "2026-12-17T07:00:00Z",
        assessment_due_at: "2027-01-16T07:00:00Z"
        })
      );

      for (const role of [
        "admin",
        "contentmanager",
        "member"
      ]) {

        const page = await browser.newPage();

        const errors = [];

        page.on("pageerror", error =>
          errors.push(error.message)
        );

        await page.route("**/*", route =>
          route.abort()
        );

        await page.setContent(`
<!doctype html>
<html lang="nl">
<body>
<p id="maintenance-status"></p>
<p id="maintenance-risk-status"></p>
<table>
<tbody id="maintenance-actions"></tbody>
</table>
<dialog id="maintenance-dialog">
<form id="maintenance-review-form">
<button id="maintenance-review-cancel" type="button">Annuleren</button>
<button type="submit">Opslaan</button>
</form>
</dialog>
</body>
</html>`);

        await page.evaluate(({ actions, role }) => {

          window.authHelpers = {
            getCurrentSession: async () => ({
              access_token: "synthetic-only"
            }),

            getCurrentProfile: async () => ({
              role,
              status: "active"
            }),

            ensureSupabaseClient: () => ({
              rpc: async name => ({
                data: name === "get_maintenance_actions"
                  ? actions
                  : {
                      measured_at: new Date().toISOString(),
                      complete: true
                    },
                error: null
              })
            })
          };

        }, { actions, role });

        await page.addScriptTag({
          content: viewScript
        });

        await page.addScriptTag({
          content: actionScript
        });

        await page.evaluate(async () =>
          window.softwareMaintenance.init()
        );

        const status = await page.locator(
          "#maintenance-status"
        ).textContent();

        if (role === "member") {
          assert.match(status, /Geen toegang/);

          assert.equal(await page.locator(
            "#maintenance-actions tr"
          ).count(), 0);

        } else {

          assert.match(status, /Openstaande onderhoudspunten/);

          const text = await page.locator(
            "#maintenance-actions"
          ).textContent();

          assert.match(text, /Sanity Studio en Vision/);
          assert.match(text, /dotenv/);
          assert.match(text, /TypeScript/);
          assert.match(text, /Onderhoudsachterstand/);

          assert.doesNotMatch(text, /Major-updates/);

          for (const [subject, date] of [
            ["dotenv", "2027-01-31"],
            ["Sanity Studio en Vision", "2027-01-31"],
            ["TypeScript", "2027-03-31"]
          ]) {
            const row = page.locator(
              "#maintenance-actions tr"
            ).filter({ hasText: subject });

            assert.equal(await row.count(), 1);

            const recommendation = await row
              .locator("td").nth(3).textContent();

            assert.ok(recommendation.includes(date));

            assert.ok(
              !recommendation.includes("Binnen 30 dagen"),
              "Duplicate deadline: " + subject
            );
          }

          const regular = page.locator(
            "#maintenance-actions tr"
          ).filter({
            hasText: "Onderhoudsachterstand"
          });

          assert.match(
            await regular.locator("td").nth(3).textContent(),
            /(?:Beoordelen uiterlijk:|Termijn overschreden).*16 jan(?:uari)?\.? 2027/i
          );

          const buttons = await page.locator(
            "#maintenance-actions button"
          ).count();

          assert.equal(
            buttons,
            role === "admin" ? actions.length : 0
          );
        }

        assert.equal(errors.length, 0);

        await page.close();
      }
    }
    finally {
      await browser.close();
    }
  });
}
