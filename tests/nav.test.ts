import { test } from "node:test";
import assert from "node:assert/strict";
import { SECTIONS, activeHref, sectionFor, sectionItems } from "../lib/nav.ts";

test("every page lands in its section", () => {
  const cases: [string, string][] = [
    ["/home", "home"],
    ["/field", "hunt"],
    ["/log", "hunt"],
    ["/hunt", "hunt"],
    ["/kennels", "hunt"],
    ["/weather", "hunt"],
    ["/map", "conserve"],
    ["/scout", "conserve"],
    ["/counts", "conserve"],
    ["/habitat", "conserve"],
    ["/boundaries", "conserve"],
    ["/season", "season"],
    ["/harvest", "season"],
    ["/report", "season"],
    ["/manage", "manage"],
    ["/help", "manage"],
    ["/admin", "manage"],
    ["/something-else", "home"],
  ];
  for (const [path, key] of cases) assert.equal(sectionFor(path).key, key, path);
});

test("the single hunt page highlights Hunts, not a prefix match on /hunts", () => {
  assert.equal(activeHref("/hunt"), "/hunts");
  assert.equal(activeHref("/hunts"), "/hunts");
});

test("command center sub-tab is for admins only", () => {
  const manage = SECTIONS.find((s) => s.key === "manage")!;
  assert.ok(!sectionItems(manage, false).some((i) => i.href === "/admin"));
  assert.ok(sectionItems(manage, true).some((i) => i.href === "/admin"));
});

test("five top-level sections, each page listed once", () => {
  assert.equal(SECTIONS.length, 5);
  const hrefs = SECTIONS.flatMap((s) => s.items.map((i) => i.href));
  assert.equal(new Set(hrefs).size, hrefs.length);
});
