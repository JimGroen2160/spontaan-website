"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");

const sharedCss = fs.readFileSync(
  "css/style.css", "utf8"
);

const portalCss = fs.readFileSync(
  "css/ledenportaal.css", "utf8"
);

const maintenanceCss = fs.readFileSync(
  "css/onderhoudsrapportage.css", "utf8"
);

const labelScript = path.resolve(
  "admin/maintenance-table-labels.js"
);

const variants = [
  {
    name: "Actueel onderhoud",
    main: true,
    labels: [
      "Prioriteit", "Onderwerp", "Bevinding",
      "Actie", "Status", "Afhandeling"
    ]
  },
  {
    name: "Onderhoudshistorie",
    labels: [
      "Datum", "Onderwerp", "Prioriteit",
      "Status", "Onderbouwing / resultaat"
    ]
  },
  {
    name: "Uitgestelde acties",
    labels: [
      "Prioriteit", "Onderwerp",
      "Onderbouwing", "Herbeoordeling"
    ]
  },
  {
    name: "Softwareversies",
    labels: [
      "Onderdeel", "Software", "Huidig",
      "Beschikbaar", "Advies"
    ]
  },
  {
    name: "Beveiligingsdetails",
    labels: [
      "Ernst", "Pakket", "Kwetsbaarheid",
      "Gevolg bij exploitatie", "Actie", "Bron"
    ]
  }
];

test(
  "Alle onderhoudsoverzichten tonen de juiste mobiele labels",
  async () => {
    const browser = await chromium.launch({
      headless: true
    });

    try {
      for (const variant of variants) {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 }
        });

        await page.setContent(`
          <!doctype html>
          <html lang="nl">
          <body class="rapportage-pagina ${
            variant.main ? "" : "maintenance-detail-page"
          }">
            <section id="${
              variant.main
                ? "software-maintenance"
                : "maintenance-details-test"
            }">
              <div class="rapportage-historie-scroll maintenance-table-container">
                <table class="rapportage-historietabel maintenance-responsive-table">
                  <thead><tr></tr></thead>
                  <tbody></tbody>
                </table>
              </div>
            </section>
          </body>
          </html>
        `);

        await page.addStyleTag({ content: sharedCss });
        await page.addStyleTag({ content: portalCss });
        await page.addStyleTag({ content: maintenanceCss });
        await page.addScriptTag({ path: labelScript });

        // Simulate dynamically loaded reporting data.
        await page.evaluate(labels => {
          const table = document.querySelector("table");

          for (const label of labels) {
            const th = document.createElement("th");
            th.textContent = label;
            table.tHead.rows[0].appendChild(th);
          }

          const row = table.tBodies[0].insertRow();

          for (let i = 0; i < labels.length; i++) {
            row.insertCell().textContent =
              "Testwaarde met voldoende lange tekst " +
              "om de mobiele tekstafbreking te controleren.";
          }
        }, variant.labels);

        await page.waitForFunction(count =>
          document.querySelectorAll(
            "td[data-label]"
          ).length === count,
          variant.labels.length
        );

        const mobile = await page.evaluate(() => {
          const cells = Array.from(
            document.querySelectorAll("tbody td")
          );

          const wrapper = document.querySelector(
            ".maintenance-table-container"
          );

          return {
            labels: cells.map(
              cell => cell.dataset.label
            ),
            renderedLabels: cells.map(cell =>
              getComputedStyle(cell, "::before")
                .content.replace(/^["']|["']$/g, "")
            ),
            horizontalOverflow:
              wrapper.scrollWidth > wrapper.clientWidth + 2
          };
        });

        assert.deepEqual(
          mobile.labels,
          variant.labels,
          variant.name
        );

        assert.deepEqual(
          mobile.renderedLabels,
          variant.labels,
          variant.name + " zichtbare labels"
        );

        assert.equal(
          mobile.horizontalOverflow,
          false,
          variant.name + " horizontale overflow"
        );

        // Verify that desktop does not repeat mobile labels.
        await page.setViewportSize({
          width: 1440,
          height: 900
        });

        const desktop = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll("tbody td")
          ).map(cell =>
            getComputedStyle(cell, "::before").content
          )
        );

        assert.ok(
          desktop.every(
            label => label === "none" || label === "normal"
          ),
          variant.name + " desktoplabels"
        );

        await page.close();

        console.log("PASS | " + variant.name);
      }
    } finally {
      await browser.close();
    }
  }
);

test(
  "Gewijzigde kolomkop werkt automatisch door",
  async () => {
    const browser = await chromium.launch({
      headless: true
    });

    try {
      const page = await browser.newPage();

      await page.setContent(`
        <table class="maintenance-responsive-table">
          <thead>
            <tr><th>Huidig</th></tr>
          </thead>
          <tbody>
            <tr><td>1.0.0</td></tr>
          </tbody>
        </table>
      `);

      await page.addScriptTag({ path: labelScript });

      await page.waitForFunction(() =>
        document.querySelector("td").dataset.label ===
          "Huidig"
      );

      await page.evaluate(() => {
        document.querySelector("th").textContent =
          "Huidige versie";
      });

      await page.waitForFunction(() =>
        document.querySelector("td").dataset.label ===
          "Huidige versie"
      );

      assert.equal(
        await page.locator("td").getAttribute("data-label"),
        "Huidige versie"
      );

      await page.close();

    } finally {
      await browser.close();
    }
  }
);

test(
  "Alle onderhoudspagina's laden de gedeelde labelfunctie",
  () => {
    for (const file of [
      "admin/rapportage.html",
      "admin/onderhoudshistorie.html",
      "admin/onderhoudsdetails.html"
    ]) {
      const html = fs.readFileSync(file, "utf8");

      assert.match(
        html,
        /maintenance-responsive-table/
      );

      assert.match(
        html,
        /maintenance-table-labels\.js/
      );

      assert.match(
        html,
        /onderhoudsrapportage\.css/
      );
    }
  }
);
