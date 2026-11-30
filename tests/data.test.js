// lib/data.js: names, regions, the month's records, how busy, links
"use strict";
const assert = require("assert");
const d = require("../lib/data");
const snap = require("../data/snapshot.json");

assert.strictEqual(d.shortName("Unidade Local de Saúde de Braga, EPE"), "ULS de Braga");
assert.strictEqual(d.shortName("Unidade Local de Saúde Castelo Branco, EPE"), "ULS Castelo Branco");
assert.strictEqual(d.shortName("Hospital de Cascais, PPP"), "Hospital de Cascais");
assert.strictEqual(d.region("Região de Saúde LVT"), "Lisboa e Vale do Tejo");
assert.strictEqual(d.region("Região de Saúde do Algarve"), "Algarve");
assert.strictEqual(d.parseLatest({ results: [{ ultimo: "2026-08-01T00:00:00+00:00" }] }), "2026-08");
assert.strictEqual(d.parseLatest({ results: [] }), null);
assert.strictEqual(d.daysIn("2026-02"), 28);
assert.strictEqual(d.monthLabel("2026-08"), "agosto de 2026");
assert.ok(d.recordsUrl("2026-08").includes(encodeURIComponent("tempo=date'2026-08-01'")));

assert.strictEqual(d.previousMonth("2026-08"), "2026-07");
assert.strictEqual(d.previousMonth("2026-01"), null, "January counts from itself");

const list = d.normalize({ results: snap.results }, snap.month, { results: snap.previous });
assert.strictEqual(list.length, 40, "40 units in August 2026");
assert.ok(list.every((u) => u.name && u.region !== "Outra" && u.services.includes("Geral")), "every unit has a general emergency and a region");
const sj = list.find((u) => u.name === "ULS de São João");
assert.deepStrictEqual(sj.services, ["Geral", "Pediátrica", "Obstétrica"]);
// the counts run from January: August is August's total minus July's
assert.deepStrictEqual(sj.visits, { geral: 111382 - 96553, ped: 49113 - 44006, obst: 8335 - 7208, total: 168830 - 147767 });
assert.strictEqual(sj.perDay, Math.round((168830 - 147767) / 31));
assert.ok(list.every((u) => u.perDay > 50 && u.perDay < 1500), "a plausible number of visits a day everywhere");
// no obstetric visits in August (the service was closed): not listed
assert.ok(!list.find((u) => /Arco Ribeirinho/.test(u.name)).services.includes("Obstétrica"));
// January: its own count; no month before for a unit: the average month so far, marked as estimated
const jan = d.normalize({ results: [{ instituicao: "Unidade Local de Saúde de Braga, EPE", regiao: "Norte", urgencias_geral: 3100 }] }, "2027-01", null);
assert.strictEqual(jan[0].visits.geral, 3100); assert.strictEqual(jan[0].estimated, false);
const est = d.normalize({ results: [{ instituicao: "X", regiao: "Norte", urgencias_geral: 8000 }] }, "2026-08", { results: [] });
assert.strictEqual(est[0].visits.geral, 1000); assert.strictEqual(est[0].estimated, true);
const pv = list.find((u) => /Póvoa/.test(u.name));
assert.deepStrictEqual(pv.services, ["Geral"], "no paediatric or obstetric service: not listed");
assert.strictEqual(new Set(list.map((u) => u.id)).size, list.length, "ids are unique");
const labels = new Set(list.map((u) => d.busyLabel(u.perDay, list)));
assert.deepStrictEqual([...labels].sort(), ["Menos procurada", "Muito procurada", "Procurada"]);
assert.ok(d.mapsUrl(sj).startsWith("https://www.google.com/maps/search/?api=1&query="));
console.log("data: ok");
