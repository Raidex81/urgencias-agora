// Urgências Agora — the live waiting times. Pure: no network, no files (main.js fetches).
//
// Source: SPMS's official TEMS interface ("Tempos médios de espera na urgência", spec
// ET-RSE-WebAPI), reached through the app's relay (supabase/functions/urgencias-tems): the
// relay keeps the SPMS credentials, which can't ship inside a public app, and answers
// { configured: false } until SPMS gives them. For each hospital and each of its emergency
// services, TEMS gives, by Manchester triage colour, the average wait (seconds) and how many
// people are waiting.
//
// TEMS lists hospitals; the app lists health units (ULS). Each hospital goes to the unit it
// belongs to: first by the table below (the hospitals of each ULS), then by the unit's own
// name, then (only where the open data's coordinates are precise) by the nearest unit.
(function () {
"use strict";

const COLOURS = [
    ["red", "Red", "Vermelho"], ["orange", "Orange", "Laranja"], ["yellow", "Yellow", "Amarelo"],
    ["green", "Green", "Verde"], ["blue", "Blue", "Azul"], ["grey", "Grey", "Cinzento"]
];
const COLOUR_NAMES = Object.fromEntries(COLOURS.map(([k, , pt]) => [k, pt]));

const norm = (s) => ` ${String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
const text = (v, max = 120) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const count = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e7 ? Math.round(v) : null);
const coord = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

// The relay's answer -> { at, institutions } (null: not switched on yet, or not usable)
function parse(json) {
    if (!json || json.ok !== true || json.configured !== true || !Array.isArray(json.institutions)) return null;
    const institutions = json.institutions.slice(0, 400).map((i) => {
        if (!i || typeof i !== "object") return null;
        const services = (Array.isArray(i.services) ? i.services : []).slice(0, 12).map((s) => {
            if (!s || typeof s !== "object") return null;
            const colours = {};
            for (const [k] of COLOURS) {
                const c = s.colours && s.colours[k];
                if (!c) continue;
                const wait = count(c.wait), people = count(c.people);
                if (wait !== null || people !== null) colours[k] = { wait, people };
            }
            if (!Object.keys(colours).length) return null;
            return { emergency: text(s.emergency) || "Urgência", queue: text(s.queue), lastUpdate: text(s.lastUpdate, 40), colours };
        }).filter(Boolean);
        const name = text(i.name);
        if (!name || !services.length) return null;
        return { id: String(i.id).slice(0, 20), name, district: text(i.district, 60), lat: coord(i.lat, 30, 45), lon: coord(i.lon, -32, -5), services };
    }).filter(Boolean);
    return institutions.length ? { at: text(json.at, 40), institutions } : null;
}

// The hospitals of each unit (accents and capitals don't matter). Longest match wins, so
// "santa maria maior" (Barcelos) beats "santa maria" (Lisbon).
const HOSPITALS = {
    "hospital-de-cascais": ["cascais"],
    "uls-castelo-branco": ["castelo branco", "amato lusitano"],
    "uls-da-arrabida": ["arrabida", "setubal", "sao bernardo", "outao"],
    "uls-da-cova-da-beira": ["cova da beira", "covilha", "pero da covilha", "fundao"],
    "uls-da-guarda": ["guarda", "sousa martins", "seia", "foz coa"],
    "uls-da-leziria": ["leziria", "santarem"],
    "uls-da-povoa-de-varzim-vila-do-conde": ["povoa de varzim", "povoa do varzim", "vila do conde"],
    "uls-da-regiao-de-aveiro": ["aveiro", "infante d pedro", "agueda", "estarreja"],
    "uls-da-regiao-de-leiria": ["leiria", "santo andre", "pombal", "alcobaca", "bernardino lopes de oliveira"],
    "uls-de-almada-seixal": ["almada", "seixal", "garcia de orta"],
    "uls-de-amadora-sintra": ["amadora", "sintra", "fernando fonseca"],
    "uls-de-barcelos-esposende": ["barcelos", "esposende", "santa maria maior"],
    "uls-de-braga": ["braga"],
    "uls-de-coimbra": ["coimbra", "universidade de coimbra", "huc", "bissaya barreto", "daniel de matos", "sobral cid", "arganil", "pediatrico de coimbra"],
    "uls-de-dao-lafoes": ["dao lafoes", "viseu", "sao teotonio", "tondela", "sao pedro do sul", "candido de figueiredo"],
    "uls-de-entre-douro-e-vouga": ["entre douro e vouga", "sao sebastiao", "santa maria da feira", "oliveira de azemeis", "sao joao da madeira", "arouca", "sao miguel oliveira de azemeis"],
    "uls-de-lisboa-ocidental": ["lisboa ocidental", "egas moniz", "sao francisco xavier", "santa cruz"],
    "uls-de-loures-odivelas": ["loures", "odivelas", "beatriz angelo"],
    "uls-de-matosinhos": ["matosinhos", "pedro hispano"],
    "uls-de-santa-maria": ["santa maria", "lisboa norte", "pulido valente"],
    "uls-de-santo-antonio": ["santo antonio", "porto", "maria pia", "julio dinis", "materno infantil do norte"],
    "uls-de-sao-joao": ["sao joao", "valongo"],
    "uls-de-sao-jose": ["sao jose", "lisboa central", "estefania", "capuchos", "curry cabral", "santa marta", "alfredo da costa"],
    "uls-de-tras-os-montes-e-alto-douro": ["tras os montes", "vila real", "chaves", "lamego", "moimenta da beira", "montalegre", "sao pedro vila real"],
    "uls-de-vila-nova-de-gaia-espinho": ["gaia", "espinho"],
    "uls-do-alentejo-central": ["alentejo central", "evora", "espirito santo de evora", "estremoz"],
    "uls-do-algarve": ["algarve", "faro", "portimao", "lagos", "barlavento", "albufeira", "loule", "vila real de santo antonio", "terras do infante"],
    "uls-do-alto-alentejo": ["alto alentejo", "portalegre", "elvas", "dr jose maria grande", "santa luzia de elvas", "ponte de sor"],
    "uls-do-alto-ave": ["alto ave", "guimaraes", "senhora da oliveira", "fafe", "sao jose fafe"],
    "uls-do-alto-minho": ["alto minho", "viana do castelo", "santa luzia", "ponte de lima", "moncao", "conde de bertiandos"],
    "uls-do-arco-ribeirinho": ["arco ribeirinho", "barreiro", "montijo", "nossa senhora do rosario"],
    "uls-do-baixo-alentejo": ["baixo alentejo", "beja", "jose joaquim fernandes", "castro verde", "moura"],
    "uls-do-baixo-mondego": ["baixo mondego", "figueira da foz"],
    "uls-do-estuario-do-tejo": ["estuario do tejo", "vila franca de xira"],
    "uls-do-litoral-alentejano": ["litoral alentejano", "santiago do cacem", "alcacer do sal", "odemira"],
    "uls-do-medio-ave": ["medio ave", "famalicao", "santo tirso"],
    "uls-do-medio-tejo": ["medio tejo", "abrantes", "tomar", "torres novas"],
    "uls-do-nordeste": ["nordeste", "braganca", "mirandela", "macedo de cavaleiros", "mogadouro"],
    "uls-do-oeste": ["oeste", "caldas da rainha", "torres vedras", "peniche"],
    "uls-do-tamega-e-sousa": ["tamega e sousa", "penafiel", "padre americo", "amarante", "cinfaes", "sao goncalo amarante"]
};
// "santa luzia de elvas" before "santa luzia" (Viana), "sao joao da madeira" before "sao joao" (Porto)
const ALIASES = Object.entries(HOSPITALS).flatMap(([id, names]) => names.map((n) => [norm(n), id])).sort((a, b) => b[0].length - a[0].length);

const STOP = new Set(["uls", "de", "da", "do", "das", "dos", "e", "hospital", "hospitalar", "centro", "unidade", "local", "saude", "epe", "ppp", "sa", "regiao", "universitario", "distrital", "sao", "santa", "santo", "dr", "dra", "geral", "urgencia"]);
const words = (s) => norm(s).trim().split(" ").filter((w) => w.length > 2 && !STOP.has(w));
const km = (a, b) => {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(x));
};
// a coordinate rounded to a whole degree in the open data isn't a place
const precise = (u) => u && typeof u.lat === "number" && typeof u.lon === "number" && !Number.isInteger(u.lat) && !Number.isInteger(u.lon);

// Which unit a TEMS hospital belongs to (its id), or null
function unitFor(inst, units) {
    const ids = new Set(units.map((u) => u.id));
    const n = norm(inst.name);
    // the hospital is known: its unit, or none if that unit isn't in today's list (never a namesake)
    const hit = ALIASES.find(([a]) => n.includes(a));
    if (hit) return ids.has(hit[1]) ? hit[1] : null;
    // no guessing from shared words: "Vila Nova de Foz Côa" isn't Gaia's. An unknown name is no unit,
    // shown apart and caught by the daily check (scripts/check-official.js), until the table learns it.
    const iw = words(inst.name).join(" ");
    const same = units.filter((u) => words(u.name).join(" ") === iw && iw);
    if (same.length === 1) return same[0].id;
    if (typeof inst.lat === "number" && typeof inst.lon === "number") {
        let near = null, d = 15;
        for (const u of units.filter(precise)) { const k = km(inst, u); if (k < d) { near = u; d = k; } }
        if (near) return near.id;
    }
    return null;
}

// { unitId: [hospital, …] } and the hospitals that matched no unit
function byUnit(live, units) {
    const out = {}, unmatched = [];
    for (const inst of (live && live.institutions) || []) {
        const id = unitFor(inst, units || []);
        if (id) (out[id] = out[id] || []).push(inst); else unmatched.push(inst.name);
    }
    for (const list of Object.values(out)) list.sort((a, b) => a.name.localeCompare(b.name, "pt"));
    return { byUnit: out, unmatched };
}

// 125 s -> "≈ 2 min"; 4800 s -> "≈ 1 h 20"
function waitLabel(seconds) {
    if (typeof seconds !== "number") return "—";
    const m = Math.round(seconds / 60);
    if (m < 1) return "sem espera";
    if (m < 60) return `≈ ${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `≈ ${h} h ${String(r).padStart(2, "0")}` : `≈ ${h} h`;
}

// "2026-12-13T14:21:25.779" -> "14:21" (TEMS's own clock, Portugal's time)
function timeLabel(stamp) {
    const m = /T(\d{2}):(\d{2})/.exec(String(stamp || ""));
    return m ? `${m[1]}:${m[2]}` : "";
}

// TEMS's times have no time zone: Portugal's. Older than 3 hours: not "now" any more.
function isOld(stamp, now = Date.now()) {
    const t = Date.parse(String(stamp || "").replace(/Z$/, ""));
    return !Number.isFinite(t) || now - t > 3 * 3600e3;
}

// What the page shows for one hospital: ready-made labels (the page can't load this file)
function display(inst, now = Date.now()) {
    return {
        name: inst.name,
        services: inst.services.map((s) => ({
            emergency: s.emergency,
            time: timeLabel(s.lastUpdate),
            old: isOld(s.lastUpdate, now),
            colours: COLOURS.filter(([k]) => s.colours[k]).map(([k]) => ({ key: k, name: COLOUR_NAMES[k], wait: waitLabel(s.colours[k].wait), people: s.colours[k].people }))
        }))
    };
}

const api = { parse, unitFor, byUnit, waitLabel, timeLabel, isOld, display, COLOURS, COLOUR_NAMES, HOSPITALS };
if (typeof module !== "undefined" && module.exports) module.exports = api; else globalThis.UA_tems = api;
})();
