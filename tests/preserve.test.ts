import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bandCount,
  bandsRequired,
  csvCell,
  ledger,
  licenseYear,
  lotRemaining,
  monthly,
  receiptText,
  registerCsv,
  reportDue,
  suggestLot,
  takenText,
  type Lot,
  type RegisterEntry,
  type Release,
} from "../lib/preserve.ts";

const lots: Lot[] = [
  { id: "a", received_on: "2026-09-10", species: "quail", count: 500, losses: 20 },
  { id: "b", received_on: "2026-11-01", species: "quail", count: 300 },
  { id: "c", received_on: "2026-11-02", species: "pheasant", count: 50, losses: 2 },
];
const releases: Release[] = [
  { id: "r1", lot_id: "a", released_on: "2026-11-05", species: "quail", count: 120 },
  { id: "r2", lot_id: "a", released_on: "2026-12-01", species: "quail", count: 100 },
  { id: "r3", lot_id: "c", released_on: "2026-12-01", species: "pheasant", count: 20 },
];
const register: RegisterEntry[] = [
  { id: "h1", date: "2026-11-05", name: "Ann Smith", taken: { quail: 30 } },
  { id: "h2", date: "2026-12-01", name: "Bo Jones", license_no: "VA123", taken: { quail: 40, pheasant: 8 } },
];

test("license year: July–June by default, GA from April, TX from September", () => {
  assert.deepEqual(licenseYear("VA", "2026-12-08"), { start: "2026-07-01", end: "2027-06-30", label: "2026-2027" });
  assert.deepEqual(licenseYear("VA", "2026-03-01"), { start: "2025-07-01", end: "2026-06-30", label: "2025-2026" });
  assert.deepEqual(licenseYear("GA", "2026-12-08"), { start: "2026-04-01", end: "2027-03-31", label: "2026-2027" });
  assert.equal(licenseYear("tx", "2026-08-31").start, "2025-09-01");
  assert.equal(licenseYear(null, "2026-07-01").start, "2026-07-01");
});

test("report due dates by state", () => {
  assert.equal(reportDue("NC", "2027-06-30")?.due, "2027-07-15");
  assert.equal(reportDue("SC", "2027-06-30")?.due, "2027-06-01");
  assert.equal(reportDue("AR", "2027-06-30")?.due, "2027-05-01");
  assert.equal(reportDue("OK", "2027-06-30")?.due, "2027-07-31");
  assert.equal(reportDue("VA", "2027-06-30"), null);
  assert.ok(bandsRequired("nc") && !bandsRequired("VA"));
});

test("ledger: received, released, taken, on hand and recovery by species", () => {
  const all = ledger(lots, releases, register);
  const q = all.find((r) => r.species === "quail")!;
  assert.deepEqual(
    { received: q.received, losses: q.losses, released: q.released, taken: q.taken, onHand: q.onHand },
    { received: 800, losses: 20, released: 220, taken: 70, onHand: 560 },
  );
  assert.equal(Math.round(q.recovery! * 100), 32);
  assert.equal(all[0].species, "quail");
  const p = all.find((r) => r.species === "pheasant")!;
  assert.equal(p.onHand, 28);
  // A window: November only. Pens count everything received up to the end.
  const nov = ledger(lots, releases, register, "2026-11-01", "2026-11-30").find((r) => r.species === "quail")!;
  assert.deepEqual({ received: nov.received, released: nov.released, taken: nov.taken, onHand: nov.onHand }, { received: 300, released: 120, taken: 30, onHand: 660 });
});

test("lots: remaining birds and the oldest lot with birds left", () => {
  assert.equal(lotRemaining(lots[0], releases), 260);
  assert.equal(suggestLot(lots, releases, "quail")?.id, "a");
  assert.equal(suggestLot(lots, [...releases, { id: "x", lot_id: "a", released_on: "2026-12-02", species: "quail", count: 300 }], "quail")?.id, "b");
  assert.equal(suggestLot(lots, releases, "chukar"), null);
});

test("monthly roll-up", () => {
  assert.deepEqual(monthly(releases, register), [
    { month: "2026-11", released: 120, taken: 30, hunters: 1 },
    { month: "2026-12", released: 120, taken: 48, hunters: 1 },
  ]);
});

test("bands, taken text and receipt", () => {
  assert.equal(bandCount("NC1001", "NC1024"), 24);
  assert.equal(bandCount("1024", "1001"), null);
  assert.equal(bandCount("", "5"), null);
  assert.equal(takenText({ quail: 6, pheasant: 2, chukar: 0 }), "6 quail, 2 pheasant");
  assert.equal(takenText({}), "No birds");
  const r = receiptText(register[1], { name: "Pine Hill", preserve: { state: "VA", license_no: "P-77" } });
  assert.match(r, /Preserve license: VA P-77/);
  assert.match(r, /Hunting license: VA123/);
  assert.match(r, /40 quail, 8 pheasant/);
});

test("CSV: quoting, formula guard and register columns", () => {
  assert.equal(csvCell('a "b", c'), '"a ""b"", c"');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell(-3), "-3");
  assert.equal(csvCell(null), "");
  const out = registerCsv(register).split("\n");
  assert.equal(out[0], "Date,Hunter,Address,Phone,License no.,License,Bobwhite quail,Pheasant,Total,Guide,Notes");
  assert.equal(out[2], "2026-12-01,Bo Jones,,,VA123,,40,8,48,,");
});

test("Birds tab shows only on preserves; preserve offered at setup", async () => {
  const { SECTIONS, sectionItems } = await import("../lib/nav.ts");
  const { SETUP_KINDS } = await import("../lib/places.ts");
  const hunt = SECTIONS.find((s) => s.key === "hunt")!;
  assert.ok(!sectionItems(hunt, false).some((i) => i.href === "/birds"));
  assert.ok(sectionItems(hunt, false, false, true).some((i) => i.href === "/birds"));
  assert.ok(SETUP_KINDS.includes("preserve"));
});
