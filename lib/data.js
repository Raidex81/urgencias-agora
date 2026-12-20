// Urgências Agora — what the SNS's open data says about each public health unit's
// emergency services. Pure: no network, no files (main.js fetches and saves).
//
// Source: the SNS Transparency Portal's open dataset "Atendimentos por Tipo de Urgência
// Hospitalar" (transparencia.sns.gov.pt): for each unit (a ULS, or Cascais), its region,
// its location, and how many emergency visits its general, paediatric and obstetric
// services had. Its counts run from January of each year (July's is January to July),
// so one month is its count minus the month before (January's is its own). Live waiting times aren't in it: those come from SPMS's
// official TEMS interface, once it gives Urgências Agora access.
(function () {
"use strict";

const BASE = "https://transparencia.sns.gov.pt/api/explore/v2.1/catalog/datasets/atendimentos-por-tipo-de-urgencia-hospitalar-link/records";
const latestMonthUrl = () => `${BASE}?select=max(tempo)%20as%20ultimo&limit=1`;
const recordsUrl = (month) => `${BASE}?where=${encodeURIComponent(`tempo=date'${month}-01'`)}&select=instituicao,regiao,localizacao_geografica,urgencias_geral,urgencias_pediatricas,urgencia_obstetricia&limit=100&order_by=instituicao`;

// "2026-08" -> "2026-07" (January has none: its count is the month's own)
function previousMonth(month) {
    const [y, m] = String(month || "").split("-").map(Number);
    if (!y || !m || m === 1) return null;
    return `${y}-${String(m - 1).padStart(2, "0")}`;
}

// "2026-08-01T00:00:00+00:00" -> "2026-08"
function parseLatest(json) {
    const v = json && Array.isArray(json.results) && json.results[0] && json.results[0].ultimo;
    const m = /^(\d{4})-(\d{2})/.exec(String(v || ""));
    return m ? `${m[1]}-${m[2]}` : null;
}

// "Unidade Local de Saúde de Braga, EPE" -> "ULS de Braga"; "Hospital de Cascais, PPP" -> "Hospital de Cascais"
function shortName(name) {
    return String(name || "").replace(/,\s*(EPE|PPP|E\.P\.E\.)\s*$/i, "").replace(/^Unidade Local de Saúde\b/i, "ULS").replace(/\s+/g, " ").trim();
}
const REGIONS = [
    [/norte/i, "Norte"], [/centro/i, "Centro"], [/lvt|lisboa/i, "Lisboa e Vale do Tejo"], [/alentejo/i, "Alentejo"], [/algarve/i, "Algarve"]
];
function region(name) {
    const hit = REGIONS.find(([re]) => re.test(String(name || "")));
    return hit ? hit[1] : "Outra";
}
const REGION_ORDER = REGIONS.map(([, r]) => r);

const daysIn = (month) => { const [y, m] = String(month).split("-").map(Number); return y && m ? new Date(y, m, 0).getDate() : 30; };
const num = (v) => (typeof v === "number" && v > 0 ? v : 0);
const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// The month's records (and the month before's, to take away) -> one entry per unit, by name.
// A service with no visits that month (closed, or not there) isn't listed for the unit.
function normalize(json, month, previousJson) {
    const rows = (json && Array.isArray(json.results) ? json.results : []).filter((r) => r && r.instituicao);
    const before = new Map((previousJson && Array.isArray(previousJson.results) ? previousJson.results : []).filter((r) => r && r.instituicao).map((r) => [r.instituicao, r]));
    const january = !previousMonth(month);
    const days = daysIn(month);
    const inMonth = (r, key) => {
        const now = num(r[key]);
        if (january) return now;
        const b = before.get(r.instituicao);
        if (!b) return null; // no month before for it: unknown
        return Math.max(0, now - num(b[key]));
    };
    return rows.map((r) => {
        let geral = inMonth(r, "urgencias_geral"), ped = inMonth(r, "urgencias_pediatricas"), obst = inMonth(r, "urgencia_obstetricia");
        const known = geral !== null;
        if (!known) { // only the running count: its average month so far
            const [, m] = String(month).split("-").map(Number);
            geral = Math.round(num(r.urgencias_geral) / m); ped = Math.round(num(r.urgencias_pediatricas) / m); obst = Math.round(num(r.urgencia_obstetricia) / m);
        }
        const loc = r.localizacao_geografica || {};
        return {
            id: slug(shortName(r.instituicao)),
            name: shortName(r.instituicao),
            fullName: String(r.instituicao).trim(),
            region: region(r.regiao),
            lat: typeof loc.lat === "number" ? loc.lat : null,
            lon: typeof loc.lon === "number" ? loc.lon : null,
            services: [geral > 0 && "Geral", ped > 0 && "Pediátrica", obst > 0 && "Obstétrica"].filter(Boolean),
            visits: { geral, ped, obst, total: geral + ped + obst },
            perDay: Math.round((geral + ped + obst) / days),
            estimated: !known
        };
    }).filter((u) => u.visits.total > 0).sort((a, b) => a.name.localeCompare(b.name, "pt"));
}

// How busy a unit is next to the others (by visits a day): "Muito procurada", "Procurada", "Menos procurada"
function busyLabel(perDay, all) {
    const xs = (all || []).map((u) => u.perDay).filter((n) => n > 0).sort((a, b) => a - b);
    if (!xs.length) return null;
    const q = (p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
    return perDay >= q(0.75) ? "Muito procurada" : perDay >= q(0.35) ? "Procurada" : "Menos procurada";
}

// "2026-08" -> "agosto de 2026"
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function monthLabel(month) {
    const [y, m] = String(month || "").split("-").map(Number);
    return y && m ? `${MONTHS[m - 1]} de ${y}` : "";
}

// Directions in the browser (by name: the dataset's coordinates are sometimes rounded)
const mapsUrl = (u) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Urgência ${u.name}`)}`;

const api = { latestMonthUrl, recordsUrl, parseLatest, previousMonth, shortName, region, REGION_ORDER, normalize, busyLabel, monthLabel, mapsUrl, daysIn };
if (typeof module !== "undefined" && module.exports) module.exports = api; else globalThis.UA_data = api;
})();
