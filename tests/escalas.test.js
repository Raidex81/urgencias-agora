// lib/escalas.js: the official schedules, matched to the app's units, and their state now
"use strict";
const assert = require("assert");
const e = require("../lib/escalas");
const d = require("../lib/data");
const snap = require("../data/snapshot.json");
const units = d.normalize({ results: snap.results }, snap.month, { results: snap.previous });
const fixture = require("./fixtures/escalas.json"); // a real answer of the relay (20/12/2026), a few ULS

// not usable: nothing
assert.strictEqual(e.parse(null), null);
assert.strictEqual(e.parse({ ok: false }), null);
assert.strictEqual(e.parse({ ok: true, days: [], services: [] }), null);
const p = e.parse(fixture);
assert.ok(p && p.services.length === fixture.services.length);
// bad rows are dropped, never shown
assert.strictEqual(e.parse({ ok: true, days: ["2026-12-20"], services: [{ uls: "ULS Braga", institution: "<b>x</b>", type: "Urgência Geral", days: { "2026-12-20": [["99:00 - 10:00", 1, ""], ["00:00 - 24:00", 42, ""]] } }] }), null);

// hours
assert.deepStrictEqual(e.hoursOf("08:30 - 20:00"), [510, 1200]);
assert.deepStrictEqual(e.hoursOf("-"), [0, 1440]);
assert.deepStrictEqual(e.hoursOf("00:00 - 24:00"), [0, 1440]);
assert.strictEqual(e.hoursOf("20:00 - 08:00"), null);
// Portugal's clock, winter and summer
assert.deepStrictEqual(e.lisbonNow(Date.parse("2026-12-20T15:00:00Z")), { date: "2026-12-20", min: 900 });
assert.deepStrictEqual(e.lisbonNow(Date.parse("2026-07-01T23:30:00Z")), { date: "2026-07-02", min: 30 });
assert.strictEqual(e.dayLabel("2026-12-21"), "seg 21/12");
assert.strictEqual(e.typeLabel("Urgência Centralizada Regional Obstétrica e Ginecológica"), "Obstétrica e Ginecológica (regional)");
assert.strictEqual(e.kind("Urgência Básica"), "Geral");
assert.strictEqual(e.kind("Urgência Ginecológica"), "Obstétrica");

// every ULS of the schedules is one of the app's units, each a different one
const ULS = ["ULS Alentejo Central", "ULS Algarve", "ULS Almada / Seixal", "ULS Alto Alentejo", "ULS Alto Ave", "ULS Alto Minho", "ULS Amadora / Sintra", "ULS Arco Ribeirinho", "ULS Arrábida", "ULS Baixo Alentejo", "ULS Baixo Mondego", "ULS Barcelos / Esposende", "ULS Braga", "ULS Castelo Branco", "ULS Coimbra", "ULS Cova da Beira", "ULS Entre Douro e Vouga", "ULS Estuário do Tejo", "ULS Gaia / Espinho", "ULS Guarda", "ULS Lezíria", "ULS Lisboa Ocidental", "ULS Litoral Alentejano", "ULS Loures / Odivelas", "ULS Matosinhos", "ULS Médio Ave", "ULS Médio Tejo", "ULS Nordeste", "ULS Oeste", "ULS Póvoa de Varzim / Vila do Conde", "ULS Região de Aveiro", "ULS Região de Leiria", "ULS Santa Maria", "ULS Santo António", "ULS São João", "ULS São José", "ULS Tâmega e Sousa", "ULS Trás-os-Montes e Alto Douro", "ULS Viseu Dão-Lafões"];
const ids = ULS.map((uls) => e.unitFor({ uls, institution: "x" }, units));
assert.ok(ids.every(Boolean), `no unit for: ${ULS.filter((_, i) => !ids[i]).join(", ")}`);
assert.strictEqual(new Set(ids).size, ULS.length, "two ULS on one unit");
assert.strictEqual(e.unitFor({ uls: "ULS Santa Maria", institution: "x" }, units), "uls-de-santa-maria");
assert.strictEqual(e.unitFor({ uls: "ULS Médio Tejo", institution: "x" }, units), "uls-do-medio-tejo");
// outside any ULS: by the hospital
const out = (institution) => e.unitFor({ uls: "Serviço não integrado em ULS", institution }, units);
assert.strictEqual(out("Hospital de Cascais Dr. José de Almeida"), "hospital-de-cascais");
assert.strictEqual(out("SUB - Hospital São José - Fafe"), "uls-do-alto-ave");
assert.strictEqual(out("SUB - Hospital São Francisco da Misericórdia de São João da Madeira"), "uls-de-entre-douro-e-vouga");

// 20/12/2026 at 15:00 in Portugal
const at = (iso) => e.forUnits(p, units, Date.parse(iso));
const r = at("2026-12-20T15:00:00Z");
assert.deepStrictEqual(r.unmatched, []);
const vfx = r.byUnit["uls-do-estuario-do-tejo"];
const ped = vfx.hospitals[0].services.find((s) => s.kind === "Pediátrica");
assert.strictEqual(ped.now.key, "ref", "Vila Franca de Xira's paediatric service: only INEM today");
assert.deepStrictEqual(vfx.kinds["Pediátrica"], { key: "ref", label: "Só doentes enviados pelo INEM", until: "", opens: "", note: "" });
assert.strictEqual(vfx.kinds["Geral"].key, "open");
assert.strictEqual(vfx.kinds["Geral"].label, "Aberta");
// the next days, days together
assert.deepStrictEqual(vfx.soon.map((g) => [g.type, g.key, g.when]), [["Pediátrica", "ref", "seg 21/12 a ter 22/12"]]);
assert.deepStrictEqual(e.soon([{ date: "2026-12-23", day: "qua 23/12", type: "X", key: "ref", hospital: "H" }, { date: "2026-12-24", type: "X", key: "ref", hospital: "H" }, { date: "2026-12-26", type: "X", key: "ref", hospital: "H" }]).map((g) => g.when), ["qua 23/12 a qui 24/12, sáb 26/12"]);
assert.strictEqual(vfx.kinds["Obstétrica"], undefined, "no obstetric service in today's schedule");
assert.strictEqual(vfx.worst, "ref");
assert.deepStrictEqual(vfx.ahead.map((a) => [a.day, a.type, a.key, a.hours]), [["seg 21/12", "Pediátrica", "ref", "00:00 - 09:00, 20:00 - 24:00"], ["ter 22/12", "Pediátrica", "ref", "00:00 - 09:00, 20:00 - 24:00"]]);
// today's full hours, for every service
assert.deepStrictEqual(ped.today.map((x) => [x.hours, x.label, x.now]), [["24 horas", "só doentes enviados pelo INEM", true]]);
assert.deepStrictEqual(vfx.hospitals[0].services.find((s) => s.kind === "Geral").today.map((x) => x.hours), ["24 horas"]);
const lou = r.byUnit["uls-de-loures-odivelas"].hospitals[0].services.find((s) => s.kind === "Pediátrica");
assert.deepStrictEqual(lou.today.map((x) => [x.hours, x.key, x.now]), [["00:00 - 09:00", "ref", false], ["09:00 - 21:00", "call", true], ["21:00 - 24:00", "ref", false]]);
assert.strictEqual(e.hoursText("-"), "todo o dia");
// periods in the same state are one; the notes keep their own hours
const louObs = r.byUnit["uls-de-loures-odivelas"].hospitals[0].services.find((s) => s.type === "Obstétrica (regional)");
assert.deepStrictEqual(louObs.today.map((x) => x.hours), ["24 horas"]);
assert.deepStrictEqual(louObs.notes, [{ note: "Bloco de partos temporariamente sem vagas", hours: ["00:00 - 03:00", "03:15 - 07:15", "13:30 - 21:00"] }]);
assert.strictEqual(louObs.now.until, "", "open all day: no 'until'");

const santarem = r.byUnit["uls-da-leziria"].hospitals[0];
assert.strictEqual(santarem.services[0].kind, "Obstétrica");
assert.strictEqual(santarem.services[0].now.key, "closed", "the most serious first");
assert.strictEqual(r.summary.closed, 1);
assert.deepStrictEqual(santarem.services[0].today.map((x) => [x.hours, x.label]), [["todo o dia", "fechada"]]);

const setubal = r.byUnit["uls-da-arrabida"].hospitals[0].services.find((s) => s.kind === "Obstétrica");
assert.strictEqual(setubal.now.key, "call");
assert.strictEqual(setubal.type, "Obstétrica e Ginecológica (regional)");
// at 05:00: only INEM, and from 09:00 open again (call SNS 24 first)
const early = at("2026-12-20T05:00:00Z").byUnit["uls-da-arrabida"].hospitals[0].services.find((s) => s.kind === "Obstétrica");
assert.strictEqual(early.now.key, "ref");
assert.strictEqual(early.now.until, "09:00");
assert.deepStrictEqual(early.next.map((x) => [x.at, x.key]), [["09:00", "call"]]);

// São Francisco Xavier's paediatric service runs 09:00-22:00: at 23:00 nobody there
const late = at("2026-12-20T23:00:00Z").byUnit["uls-de-lisboa-ocidental"].hospitals[0].services.find((s) => s.kind === "Pediátrica");
assert.strictEqual(late.now.key, "off");
assert.strictEqual(late.now.label, "Sem atendimento a esta hora");
const beforeU = at("2026-12-20T07:00:00Z").byUnit["uls-de-lisboa-ocidental"];
const before = beforeU.hospitals[0].services.find((s) => s.kind === "Pediátrica");
assert.strictEqual(before.now.label, "Sem atendimento agora: abre às 09:00");
assert.deepStrictEqual([beforeU.kinds["Pediátrica"].key, beforeU.kinds["Pediátrica"].opens], ["off", "09:00"]);

// a note shown with its slot: the delivery room with no places
const sm = r.byUnit["uls-de-santa-maria"].hospitals[0].services.find((s) => s.type === "Obstétrica");
assert.strictEqual(sm.now.note, "Bloco de partos temporariamente sem vagas"); // 14:00-18:00

// the unit's hospitals: the main one first (most services), small ones after
const evora = r.byUnit["uls-do-alentejo-central"].hospitals.map((h) => h.name);
assert.deepStrictEqual(evora, ["Hospital Espírito Santo - Évora", "SUB de Estremoz"]);
// ---- Names and structures change: renamed, new, merged, split, moved ----
const U = (uls, institution = "x") => e.unitFor({ uls, institution }, units);
// same ULS, written another way
assert.strictEqual(U("ULS DA LEZÍRIA"), "uls-da-leziria");
assert.strictEqual(U("Unidade Local de Saúde da Lezíria, E.P.E."), "uls-da-leziria");
assert.strictEqual(U("ULS de Viseu Dão-Lafões"), "uls-de-dao-lafoes");
assert.strictEqual(U("ULS  Almada-Seixal"), "uls-de-almada-seixal");
assert.strictEqual(U("ULS Póvoa de Varzim/Vila do Conde"), "uls-da-povoa-de-varzim-vila-do-conde");
// a new ULS, or two merged into one: no unit (shown apart), never the nearest name
assert.strictEqual(U("ULS Lisboa Norte"), null, "not Lisboa Ocidental");
assert.strictEqual(U("ULS Almada / Seixal / Arco Ribeirinho"), null, "a merger fits two units: none");
assert.strictEqual(U("ULS Médio"), null, "Médio Ave or Médio Tejo: none");
// a ULS split in two: each part is still within the unit people know
assert.strictEqual(U("ULS Algarve Barlavento"), "uls-do-algarve");
// a hospital moved to another ULS: the official schedule's ULS wins over the hospital table
assert.strictEqual(U("ULS Lezíria", "SUB - Hospital Nossa Senhora da Graça - Tomar"), "uls-da-leziria");
// outside any ULS, by the hospital, however it is written
assert.strictEqual(U("Serviço Não Integrado em ULS", "HOSPITAL DE CASCAIS, PPP"), "hospital-de-cascais");
assert.strictEqual(U("Serviço não integrado em ULS", "Hospital Novo do Oriente de Lisboa"), null);

// what has no unit is kept, with its state, apart
const moved = JSON.parse(JSON.stringify(fixture));
moved.services.push({ uls: "ULS Lisboa Norte", institution: "Hospital Novo", region: "", type: "Urgência Geral", days: { "2026-12-20": [["00:00 - 24:00", 2, ""]] } });
const rm = e.forUnits(e.parse(moved), units, Date.parse("2026-12-20T15:00:00Z"), Date.parse("2026-12-20T14:58:00Z"));
assert.deepStrictEqual(rm.unmatched, ["ULS Lisboa Norte"]);
assert.deepStrictEqual(rm.others.map((o) => [o.institution, o.type, o.key]), [["Hospital Novo", "Geral", "closed"]]);

// ---- Freshness: a schedule that may be old never looks like today's ----
const T = (iso) => Date.parse(iso);
const ok = e.forUnits(p, units, T("2026-12-20T20:30:00Z"), T("2026-12-20T20:28:00Z"));
assert.strictEqual(ok.fresh.current, true);
assert.strictEqual(ok.fresh.updated, "hoje às 19:50");
assert.strictEqual(ok.fresh.ago, "há 40 min");
assert.strictEqual(ok.byUnit["uls-do-estuario-do-tejo"].kinds["Pediátrica"].key, "ref");
const notCurrent = (r, why) => {
    assert.strictEqual(r.fresh.current, false);
    assert.ok(r.fresh.reasons.some((x) => x.includes(why)), `${why}: ${r.fresh.reasons}`);
    assert.strictEqual(r.stale, true);
    for (const u of Object.values(r.byUnit)) for (const k of Object.values(u.kinds)) assert.strictEqual(k.key, "unknown", "no confirmed state");
    assert.deepStrictEqual([r.summary.closed, r.summary.ref], [0, 0], "no count of closures");
    assert.deepStrictEqual(r.others, []);
};
// the SNS hasn't refreshed them for over 3 hours
notCurrent(e.forUnits(p, units, T("2026-12-20T23:30:00Z"), T("2026-12-20T23:29:00Z")), "não são atualizadas desde hoje às 19:50");
// the app couldn't read them for 30 minutes
notCurrent(e.forUnits(p, units, T("2026-12-20T20:40:00Z"), T("2026-12-20T20:10:00Z")), "não as consegue ler desde hoje às 20:10");
// the relay could only give its old copy
notCurrent(e.forUnits({ ...p, stale: true }, units, T("2026-12-20T20:30:00Z"), T("2026-12-20T20:29:00Z")), "não respondeu");
// the next morning, an old answer: updated yesterday and not covering today... (days 20-22 here: use the 23rd)
notCurrent(e.forUnits(p, units, T("2026-12-23T09:00:00Z"), T("2026-12-23T08:59:00Z")), "não incluem o dia de hoje");
assert.strictEqual(e.freshness(p, T("2026-12-21T09:00:00Z"), T("2026-12-21T09:00:00Z")).updated, "ontem às 19:50");
// none at all
assert.strictEqual(e.forUnits(null, units).fresh.current, false);
console.log("escalas: ok");
