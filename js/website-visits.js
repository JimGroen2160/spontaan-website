(function () {
  "use strict";

  if (!["spontaan-angerlo.nl", "www.spontaan-angerlo.nl"]
      .includes(location.hostname)) return;

  if (/^\/(?:admin|leden|studio)(?:\/|$)/.test(location.pathname)) {
    return;
  }

  if (navigator.webdriver) return;

  if (/bot|crawler|spider|lighthouse/i.test(navigator.userAgent)) {
    return;
  }

  async function recordVisit() {
    if (window.__spontaanVisitRecorded) return;
    if (document.visibilityState !== "visible") return;

    window.__spontaanVisitRecorded = true;

    try {
      await fetch("/api/website-visit", {
        method: "POST",
        keepalive: true
      });
    } catch {
      // Measurement must never interrupt the website.
    }
  }

  if (document.visibilityState === "visible") {
    recordVisit();
  } else {
    document.addEventListener("visibilitychange", recordVisit);
  }
})();