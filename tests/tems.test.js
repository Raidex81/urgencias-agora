// lib/tems.js: the relay's answer, which unit each hospital belongs to, the labels
"use strict";
const assert = require("assert");
const t = require("../lib/tems");
const d = require("../lib/data");
const snap = require("../data/snapshot.json");
const units = d.normalize({ results: snap.results }, snap.month, { results: snap.previous });

// not switched on yet, or broken: nothing (the app keeps "Tempos agora")
assert.strictEqual(t.parse({ ok: true, configured: false }), null);
assert.strictEqual(t.parse({ ok: false, configured: true, error: "SPMS unavailable" }), null);
assert.strictEqual(t.parse(null), null);
assert.strictEqual(t.parse({ ok: true, configured: true, institutions: [] }), null);

const svc = (extra = {}) => ({ emergency: "Urgência Geral", queue: "Adultos", lastUpdate: "2026-12-13T14:21:25.779", colours: { red: { wait: 0, people: 0 }, orange: { wait: 1500, people: 3 }, yellow: { wait: 4800, people: 12 }, green: { wait: 9000, people: 20 }, blue: { wait: 600, people: 1 } }, ...extra });
const relay = {
    ok: true, configured: true, at: "2026-12-13T14:25:00Z",
    institutions: [
        { id: "1", name: "Hospital de Santa Maria", lat: 38.748, lon: -9.161, services: [svc()] },
        { id: "2", name: "Hospital Pulido Valente", services: [svc()] },
        { id: "3", name: "Hospital Pedro Hispano", services: [svc()] },
        { id: "4", name: "Hospital Santa Maria Maior, Barcelos", services: [svc()] },
        { id: "5", name: "Hospital S. Sebastião – Santa Maria da Feira", services: [svc()] },
        { id: "6", name: "Hospital de São João da Madeira", services: [svc()] },
        { id: "7", name: "Centro Hospitalar Universitário de São João", services: [svc()] },
        { id: "8", name: "Hospital Garcia de Orta", services: [svc()] },
        { id: "9", name: "Hospital de Santa Luzia de Elvas", services: [svc()] },
        { id: "10", name: "Hospital de Santa Luzia - Viana do Castelo", services: [svc()] },
        { id: "11", name: "Hospital Dona Estefânia", services: [svc({ emergency: "Urgência Pediátrica" })] },
        { id: "12", name: "Clínica Nenhures", services: [svc()] },
        { id: "13", name: "Unidade Sem Nome Conhecido", lat: 38.7301, lon: -9.4182, services: [svc()] }, // next to Cascais, by coordinates
        { id: "14", name: "Hospital Sem Tempos", services: [{ emergency: "Geral", colours: {} }] },
        { id: "15", name: "<img src=x onerror=alert(1)>", services: [svc({ colours: { red: { wait: -5, people: "x" } } })] },
        "nonsense", null
    ]
};
const live = t.parse(relay);
assert.ok(live);
assert.ok(!live.institutions.some((i) => i.name === "Hospital Sem Tempos"), "a hospital with no times isn't listed");
assert.ok(!live.institutions.some((i) => /onerror/.test(i.name)), "bad numbers: no times, so not listed");

const unit = (name) => t.unitFor({ name }, units);
assert.strictEqual(unit("Hospital de Santa Maria"), "uls-de-santa-maria");
assert.strictEqual(unit("Hospital Pulido Valente"), "uls-de-santa-maria");
assert.strictEqual(unit("Hospital Pedro Hispano"), "uls-de-matosinhos");
assert.strictEqual(unit("Hospital Santa Maria Maior, Barcelos"), "uls-de-barcelos-esposende", "not Lisbon's Santa Maria");
assert.strictEqual(unit("Hospital S. Sebastião – Santa Maria da Feira"), "uls-de-entre-douro-e-vouga");
assert.strictEqual(unit("Hospital de São João da Madeira"), "uls-de-entre-douro-e-vouga", "not Porto's São João");
assert.strictEqual(unit("Centro Hospitalar Universitário de São João"), "uls-de-sao-joao");
assert.strictEqual(unit("Hospital Garcia de Orta"), "uls-de-almada-seixal");
assert.strictEqual(unit("Hospital de Santa Luzia de Elvas"), "uls-do-alto-alentejo");
assert.strictEqual(unit("Hospital de Santa Luzia - Viana do Castelo"), "uls-do-alto-minho");
assert.strictEqual(unit("Hospital Dona Estefânia"), "uls-de-sao-jose");
assert.strictEqual(unit("Hospital Professor Doutor Fernando Fonseca"), "uls-de-amadora-sintra");
assert.strictEqual(unit("Hospital Beatriz Ângelo"), "uls-de-loures-odivelas");
assert.strictEqual(unit("Hospital Distrital de Santarém"), "uls-da-leziria");
assert.strictEqual(unit("Hospital de Faro"), "uls-do-algarve");
assert.strictEqual(unit("Hospital Distrital da Figueira da Foz"), "uls-do-baixo-mondego");
assert.strictEqual(unit("Clínica Nenhures"), null);
// every unit in the table exists in the open data
const ids = new Set(units.map((u) => u.id));
for (const id of Object.keys(t.HOSPITALS)) assert.ok(ids.has(id), `${id} is a unit`);
// a known hospital whose unit isn't in today's list goes nowhere (never to a namesake)
assert.strictEqual(t.unitFor({ name: "Hospital Santa Maria Maior" }, units.filter((u) => u.id !== "uls-de-barcelos-esposende")), null);
// coordinates only count where the open data's are precise (Santa Maria's longitude is rounded to -9)
assert.strictEqual(t.unitFor({ name: "Unidade Sem Nome Conhecido", lat: 38.7301, lon: -9.4182 }, units), "hospital-de-cascais");
assert.notStrictEqual(t.unitFor({ name: "Unidade Sem Nome Conhecido", lat: 38.7500, lon: -9.0 }, units), "uls-de-santa-maria");
assert.strictEqual(t.unitFor({ name: "Unidade Sem Nome Conhecido", lat: 39.9, lon: -6.9 }, units), null, "nothing within 15 km: no unit");

const m = t.byUnit(live, units);
assert.deepStrictEqual(m.byUnit["uls-de-santa-maria"].map((i) => i.name), ["Hospital de Santa Maria", "Hospital Pulido Valente"]);
assert.deepStrictEqual(m.unmatched, ["Clínica Nenhures"]);

assert.strictEqual(t.waitLabel(0), "sem espera");
assert.strictEqual(t.waitLabel(125), "≈ 2 min");
assert.strictEqual(t.waitLabel(4800), "≈ 1 h 20");
assert.strictEqual(t.waitLabel(7200), "≈ 2 h");
assert.strictEqual(t.waitLabel(null), "—");
assert.strictEqual(t.timeLabel("2026-12-13T14:21:25.779"), "14:21");
assert.strictEqual(t.isOld("2026-12-13T14:21:25", Date.parse("2026-12-13T15:00:00")), false);
assert.strictEqual(t.isOld("2026-12-13T09:00:00", Date.parse("2026-12-13T15:00:00")), true);
assert.strictEqual(t.isOld("", Date.now()), true);

const shown = t.display(m.byUnit["uls-de-sao-jose"][0], Date.parse("2026-12-13T14:30:00"));
assert.deepStrictEqual(shown.services[0].colours.map((c) => c.key), ["red", "orange", "yellow", "green", "blue"], "Manchester order");
assert.strictEqual(shown.services[0].colours[2].wait, "≈ 1 h 20");
assert.strictEqual(shown.services[0].colours[2].people, 12);
assert.strictEqual(shown.services[0].emergency, "Urgência Pediátrica");
assert.strictEqual(shown.services[0].old, false);
// every hospital of the SNS's official schedules (with its ULS) goes to its own unit
const e = require("../lib/escalas");
const outside = { "Hospital de Cascais Dr. José de Almeida": "hospital-de-cascais", "SUB - Hospital São Francisco da Misericórdia de São João da Madeira": "uls-de-entre-douro-e-vouga", "SUB - Hospital São José - Fafe": "uls-do-alto-ave" };
for (const [h, uls] of require("./fixtures/hospitals.json")) {
    const want = outside[h] || e.unitFor({ uls, institution: h }, units);
    assert.strictEqual(t.unitFor({ name: h }, units), want, `${h} (${uls})`);
}
// hospital names written another way still go home; unknown ones go nowhere (never a namesake)
for (const [name, want] of [["HOSPITAL DISTRITAL DE SANTARÉM, EPE", "uls-da-leziria"], ["H. Garcia de Orta", "uls-de-almada-seixal"], ["Hospital  Pedro   Hispano", "uls-de-matosinhos"],
    ["Hospital de Vila Nova de Foz Côa", "uls-da-guarda"], ["Hospital Novo do Oriente de Lisboa", null], ["Hospital Vila Nova", null], ["Hospital Lisboa", null]])
    assert.strictEqual(t.unitFor({ name }, units), want, name);
console.log("tems: ok");
