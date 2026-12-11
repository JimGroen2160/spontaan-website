(function () {
  "use strict";

  function apply(table) {
    if (!table || !table.tHead) return;

    const headings = Array.from(
      table.tHead.querySelectorAll("th"),
      heading => heading.textContent.trim()
    );

    for (const body of table.tBodies) {
      for (const row of body.rows) {
        for (const cell of row.cells) {
          const label = headings[cell.cellIndex];

          if (label) {
            cell.dataset.label = label;
          } else {
            delete cell.dataset.label;
          }
        }
      }
    }
  }

  function initialize() {
    const tables = document.querySelectorAll(
      ".maintenance-responsive-table"
    );

    for (const table of tables) {
      apply(table);

      const observer = new MutationObserver(() => {
        apply(table);
      });

      observer.observe(table, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
  }

  window.maintenanceTableLabels = { apply };

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialize
    );
  } else {
    initialize();
  }
})();
