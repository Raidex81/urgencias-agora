// Urgências Agora — daily check against the live official data (run by .github/workflows/check-official.yml).
// Fails, so GitHub sends an email, when:
//   - the SNS's schedules list a hospital or ULS the app can't place in one of its units (a new or
//     renamed hospital, or a change in the ULS map): it's shown apart in the app until the table learns it;
//   - the schedules aren't current (the relay or the SNS report stopped refreshing them);
//   - fewer units than expected have a schedule;
//   - once SPMS gives access: a hospital of the live waiting times has no unit.
"use strict";
const data = require("../lib/data");
const tems = require("../lib/tems");
const escalas = require("../lib/escalas");
const RELAY = "https://hblndwtdksnxlzlhiqir.supabase.co/functions/v1";

const getJson = async (url) => {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
};

(async () => {
    const problems = [];
    const month = data.parseLatest(await getJson(data.latestMonthUrl()));
    const units = data.normalize(await getJson(data.recordsUrl(month)), month, await getJson(data.recordsUrl(data.previousMonth(month))));
    console.log(`Open data: ${units.length} units (${month}).`);
    if (units.length < 35) problems.push(`only ${units.length} units in the open data`);

    const raw = escalas.parse(await getJson(`${RELAY}/urgencias-escalas`).catch((e) => { problems.push(`schedules relay: ${e.message}`); return null; }));
    const r = escalas.forUnits(raw, units);
    console.log(`Schedules: ${raw ? raw.services.length : 0} services; updated ${r.fresh.updated || "?"}; ${Object.keys(r.byUnit).length} units with a schedule.`);
    if (!r.fresh.current) problems.push(`schedules not current: ${r.fresh.reasons.join("; ")}`);
    if (r.unmatched.length) problems.push(`schedules with no unit (add them to lib/tems.js or check lib/escalas.js): ${r.unmatched.join("; ")}`);
    if (raw && Object.keys(r.byUnit).length < 35) problems.push(`only ${Object.keys(r.byUnit).length} units have a schedule`);
    // every hospital of the schedules, by its own name, goes to the same unit as its ULS (the table is right)
    if (raw) for (const sv of raw.services) {
        const byUls = escalas.unitFor(sv, units), byName = tems.unitFor({ name: sv.institution }, units);
        if (byUls && byName !== byUls) problems.push(`hospital table: "${sv.institution}" goes to ${byName}, its ULS to ${byUls}`);
    }

    const live = await getJson(`${RELAY}/urgencias-tems`).catch((e) => { problems.push(`waiting-times relay: ${e.message}`); return null; });
    if (live && live.configured === false) console.log("Live waiting times: still waiting for SPMS access.");
    else if (live) {
        const p = tems.parse(live);
        if (!p) problems.push("live waiting times: no usable answer");
        else { const m = tems.byUnit(p, units); if (m.unmatched.length) problems.push(`live waiting times with no unit: ${m.unmatched.join("; ")}`); console.log(`Live waiting times: ${p.institutions.length} hospitals.`); }
    }

    const unique = [...new Set(problems)];
    if (unique.length) { console.error(`\n${unique.length} problem(s):\n- ${unique.join("\n- ")}`); process.exit(1); }
    console.log("\nAll official data matches the app.");
})().catch((e) => { console.error(e); process.exit(1); });
