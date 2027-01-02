"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = { window: {} };

vm.runInNewContext(
  fs.readFileSync(
    path.join(__dirname, "../admin/rapportage.js"),
    "utf8"
  ),
  context
);

const {
  calendarMonthStatus,
  canCompareVisitors
} = context.window.rapportage;

const january = "2027-01-02T08:00:00Z";
const april = "2027-04-02T08:00:00Z";

const row = (period, visitors) => ({ period, visitors });

test("December 2026 remains a partial reporting month", () => {
  assert.equal(
    calendarMonthStatus("2026-12", april),
    "partial"
  );
});

test("Current calendar month is incomplete", () => {
  assert.equal(
    calendarMonthStatus("2027-01", january),
    "partial"
  );
});

test("Closed calendar month is recognized", () => {
  assert.equal(
    calendarMonthStatus("2027-02", april),
    "closed"
  );
});

test("Future and invalid periods remain unknown", () => {
  assert.equal(
    calendarMonthStatus("2027-05", april),
    "unknown"
  );

  assert.equal(
    calendarMonthStatus("2027-13", april),
    "unknown"
  );

  assert.equal(
    calendarMonthStatus("2026-11", april),
    "unknown"
  );
});

test("Partial December and January cannot be compared", () => {
  assert.equal(canCompareVisitors(
    row("2027-01", 20),
    row("2026-12", 200),
    january
  ), false);
});

test("Adjacent closed months can be compared", () => {
  assert.equal(canCompareVisitors(
    row("2027-03", 200),
    row("2027-02", 150),
    april
  ), true);
});

test("Missing visitor measurements cannot be compared", () => {
  assert.equal(canCompareVisitors(
    row("2027-03", null),
    row("2027-02", 150),
    april
  ), false);
});

test("Measured zero remains a valid visitor count", () => {
  assert.equal(canCompareVisitors(
    row("2027-03", 0),
    row("2027-02", 150),
    april
  ), true);
});

test("Non-adjacent months cannot be compared", () => {
  assert.equal(canCompareVisitors(
    row("2027-03", 200),
    row("2027-01", 150),
    april
  ), false);
});

test("Month boundary follows Amsterdam time", () => {
  assert.equal(calendarMonthStatus(
    "2027-01",
    "2027-01-31T23:00:00Z"
  ), "closed");
});

test("Invalid measurement dates remain unknown", () => {
  assert.equal(
    calendarMonthStatus("2027-01", "invalid"),
    "unknown"
  );
});

test("Negative visitor counts cannot be compared", () => {
  assert.equal(canCompareVisitors(
    row("2027-03", -1),
    row("2027-02", 150),
    april
  ), false);
});

test("Current month cannot be compared with closed month", () => {
  assert.equal(canCompareVisitors(
    row("2027-04", 20),
    row("2027-03", 150),
    april
  ), false);
});

test("December remains incomparable after January closes", () => {
  assert.equal(canCompareVisitors(
    row("2027-01", 200),
    row("2026-12", 150),
    april
  ), false);
});


const {
  qualityMeasurementState,
  getGeneralStatus,
  buildAttentionPoints
} = context.window.rapportage;

const qualityRow = (period, score = null) => ({
  period,
  visitors: 100,
  performance: score,
  accessibility: score,
  bestPractices: score,
  seo: score
});

test("January measurement is not overdue on January 2", () => {
  assert.equal(qualityMeasurementState(
    qualityRow("2027-01"),
    "2027-01-02T08:00:00Z"
  ), "scheduled");
});

test("Measurement remains scheduled before Monday 06:15", () => {
  assert.equal(qualityMeasurementState(
    qualityRow("2027-01"),
    "2027-01-04T05:14:00Z"
  ), "scheduled");
});

test("Missing result is identified after scheduled start", () => {
  assert.equal(qualityMeasurementState(
    qualityRow("2027-01"),
    "2027-01-04T06:00:00Z"
  ), "missing");
});

test("Complete quality measurements remain available", () => {
  assert.equal(qualityMeasurementState(
    qualityRow("2027-01", 95),
    "2027-01-04T08:00:00Z"
  ), "available");
});

test("Partial quality measurements are incomplete", () => {
  const measurement = qualityRow("2027-01", 95);
  measurement.seo = null;

  assert.equal(qualityMeasurementState(
    measurement,
    "2027-01-04T08:00:00Z"
  ), "incomplete");
});

test("Historical missing measurements remain missing", () => {
  assert.equal(qualityMeasurementState(
    qualityRow("2026-12"),
    "2027-01-02T08:00:00Z"
  ), "missing");
});

test("Future measurement period remains unknown", () => {
  assert.equal(qualityMeasurementState(
    qualityRow("2027-02"),
    "2027-01-02T08:00:00Z"
  ), "unknown");
});

test("Missing scores never produce green quality status", () => {
  assert.notEqual(
    getGeneralStatus(qualityRow("2026-12")).code,
    "good"
  );
});

test("Incomplete scores never produce green quality status", () => {
  const measurement = qualityRow("2026-12", 95);
  measurement.seo = null;

  assert.equal(
    getGeneralStatus(measurement).code,
    "attention"
  );
});

test("Complete good scores retain green status", () => {
  assert.equal(
    getGeneralStatus(qualityRow("2026-12", 95)).code,
    "good"
  );
});

test("Measured zero is a genuine critical score", () => {
  assert.equal(
    getGeneralStatus(qualityRow("2026-12", 0)).code,
    "action"
  );
});

test("Critical measured score remains visible with missing scores", () => {
  const measurement = qualityRow("2026-12", 50);
  measurement.seo = null;

  assert.equal(
    getGeneralStatus(measurement).code,
    "action"
  );
});

test("Historical missing scores remain attention points", () => {
  const measurement = qualityRow("2026-12");

  const points = buildAttentionPoints(
    [measurement],
    measurement
  );

  assert.equal(
    points.some(point => point.metric === "missing"),
    true
  );
});
