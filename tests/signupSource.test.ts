import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanFrom,
  fromBetaPage,
  signupSource,
  sourceCounts,
  sourceLabel,
} from "../lib/signupSource.ts";

test("cleanFrom makes a short slug", () => {
  assert.equal(cleanFrom("Instagram"), "instagram");
  assert.equal(cleanFrom(" Reel #2!"), "reel-2");
  assert.equal(cleanFrom(["fb", "x"]), "fb");
  assert.equal(cleanFrom(""), null);
  assert.equal(cleanFrom("!!!"), null);
  assert.equal(cleanFrom(undefined), null);
  assert.equal(cleanFrom("a".repeat(80))?.length, 40);
});

test("signupSource and labels", () => {
  assert.equal(signupSource("beta"), "beta");
  assert.equal(signupSource("beta", "instagram"), "beta:instagram");
  assert.equal(sourceLabel("beta:instagram"), "/beta · Instagram");
  assert.equal(sourceLabel("beta:fb"), "/beta · Facebook");
  assert.equal(sourceLabel("beta:quail-forever"), "/beta · Quail forever");
  assert.equal(sourceLabel("beta"), "/beta link");
  assert.equal(sourceLabel("home"), "Home page");
  assert.equal(sourceLabel(null), "Before tracking");
  assert.ok(
    fromBetaPage("beta:ig") &&
      fromBetaPage("beta") &&
      !fromBetaPage("home") &&
      !fromBetaPage(null),
  );
});

test("sourceCounts groups, counts recent and invited", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const rows = [
    {
      source: "beta:instagram",
      created_at: "2026-12-09T00:00:00Z",
      invited_at: null,
    },
    {
      source: "beta:instagram",
      created_at: "2026-11-01T00:00:00Z",
      invited_at: "2026-11-02T00:00:00Z",
    },
    { source: "home", created_at: "2026-12-08T00:00:00Z" },
    { source: null, created_at: "2026-10-01T00:00:00Z" },
  ];
  const c = sourceCounts(rows, now);
  assert.equal(c[0].label, "/beta · Instagram");
  assert.deepEqual([c[0].total, c[0].last7d, c[0].invited], [2, 1, 1]);
  assert.equal(c.length, 3);
  assert.equal(c.find((x) => x.label === "Before tracking")?.total, 1);
});
