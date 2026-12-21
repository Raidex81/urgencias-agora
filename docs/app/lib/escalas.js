// Urgências Agora — the official emergency schedules ("Escalas de Urgências do SNS"). Pure: no network.
//
// Source: the SNS's public report at sns.gov.pt/servicos-de-urgencia-sns/ (by SPMS, from what the
// health units enter), read through the app's relay (supabase/functions/urgencias-escalas). For
// today and the next six days, each hospital's emergency services with their hours and state:
//   1 open · 3 open, call SNS 24 first (obstetrics/gynaecology) · 5 open, new paediatric model
//   (call SNS 24 first) · 4 only cases sent by CODU/INEM or from inside the hospital · 2 closed.
// The schedules name ULS and hospitals; each one goes to the app's unit with the same ULS name
// (or, outside any ULS, by the hospital: lib/tems.js's table).
(function () {
    "use strict";
    const tems = typeof require === "function" ? require("./tems") : globalThis.UA_tems;

    const STATES = {
        1: { key: "open", label: "Aberta" },
        2: { key: "closed", label: "Fechada" },
        3: { key: "call", label: "Aberta: ligue antes ao SNS 24" },
        4: { key: "ref", label: "Só doentes enviados pelo INEM (112)" },
        5: { key: "call", label: "Aberta: ligue antes ao SNS 24 (novo modelo)" }
    };
    // a slot's state in a few words, for the day's schedule
    const SHORT = { open: "aberta", call: "aberta, ligue antes ao SNS 24", ref: "só doentes enviados pelo INEM", closed: "fechada" };
    // "00:00 - 24:00" -> "24 horas"; "-" -> "todo o dia"
    const hoursText = (h) => (h === "00:00 - 24:00" ? "24 horas" : h === "-" || !h ? "todo o dia" : h);
    // what a kind's line says, for everyone at a glance
    const ROW = { open: "Aberta", call: "Aberta: ligue antes ao SNS 24", ref: "Só doentes enviados pelo INEM", closed: "Fechada", off: "Fechada a esta hora" };
    const RANK = { open: 0, call: 1, ref: 2, closed: 3, off: 3 };
    const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

    const text = (v, max = 160) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
    const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    const STOP = new Set(["uls", "de", "da", "do", "das", "dos", "e", "regiao", "unidade", "local", "saude"]);
    const words = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));

    // The relay's answer -> { at, updated, stale, days, services } (null if not usable)
    function parse(json) {
        if (!json || json.ok !== true || !Array.isArray(json.services) || !Array.isArray(json.days)) return null;
        const days = json.days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 14);
        const services = json.services.slice(0, 600).map((s) => {
            if (!s || typeof s !== "object" || !s.days || typeof s.days !== "object") return null;
            const out = {};
            for (const d of days) {
                const slots = (Array.isArray(s.days[d]) ? s.days[d] : []).slice(0, 24).map((x) => {
                    if (!Array.isArray(x) || !STATES[x[1]]) return null;
                    const span = hoursOf(x[0]);
                    return span ? { hours: text(x[0], 20), from: span[0], to: span[1], state: x[1], note: text(x[2]) } : null;
                }).filter(Boolean);
                if (slots.length) out[d] = slots;
            }
            const institution = text(s.institution), type = text(s.type);
            return institution && type && Object.keys(out).length ? { uls: text(s.uls), institution, type, days: out } : null;
        }).filter(Boolean);
        return services.length ? { at: text(json.at, 40), updated: text(json.updated, 40), stale: !!json.stale, days, services } : null;
    }

    // "08:30 - 20:00" -> [510, 1200]; "-" (all day, for a closed service) -> [0, 1440]
    function hoursOf(s) {
        const t = String(s || "").trim();
        if (t === "-" || t === "") return [0, 1440];
        const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(t);
        if (!m) return null;
        const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
        return a >= 0 && b <= 1440 && a < b ? [a, b] : null;
    }

    // Now in Portugal: { date: "2026-12-20", min: minutes since midnight }
    function lisbonNow(now = Date.now()) {
        const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
            .formatToParts(new Date(now)).map((x) => [x.type, x.value]));
        return { date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute };
    }
    const dayLabel = (d) => { const [y, m, dd] = d.split("-").map(Number); const w = new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); return `${DOW[w]} ${String(dd).padStart(2, "0")}/${String(m).padStart(2, "0")}`; };
    const clock = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

    // "Urgência Centralizada Regional Obstétrica e Ginecológica" -> "Obstétrica e Ginecológica (regional)"
    function typeLabel(t) {
        let s = String(t || "").replace(/^Urgência\s+/i, "");
        const regional = /^Centralizada Regional\s+/i.test(s);
        s = s.replace(/^Centralizada Regional\s+/i, "");
        return regional ? `${s} (regional)` : s;
    }
    // which of the app's three kinds a service is
    const kind = (t) => (/pedi/i.test(t) ? "Pediátrica" : /obst|gine/i.test(t) ? "Obstétrica" : "Geral");

    // Which of the app's units a service belongs to (its id), or null
    function unitFor(sv, units) {
        if (/n[aã]o integrado/i.test(sv.uls) || !sv.uls) return tems ? tems.unitFor({ name: sv.institution }, units) : null;
        const uw = words(sv.uls);
        let best = null, score = 0, tie = false;
        for (const u of units) {
            const s = words(u.name).filter((w) => uw.includes(w)).length;
            if (s > score) { best = u; score = s; tie = false; } else if (s && s === score) tie = true;
        }
        return best && !tie ? best.id : null;
    }

    // Back-to-back slots in the same state are one period (they often differ only by a note)
    function merge(slots) {
        const out = [];
        for (const x of slots) {
            const last = out[out.length - 1];
            if (last && STATES[last.state].key === STATES[x.state].key && last.to === x.from) last.to = x.to;
            else out.push({ from: x.from, to: x.to, state: x.state });
        }
        return out;
    }
    const span = (x) => (x.from === 0 && x.to === 1440 ? "24 horas" : `${clock(x.from)} - ${x.to === 1440 ? "24:00" : clock(x.to)}`);

    // One service's state now: its slot that holds this minute (until the end of its period); none: not running at this hour
    function stateAt(slots, min) {
        const s = slots.find((x) => x.from <= min && min < x.to);
        const p = s && merge(slots).find((x) => x.from <= min && min < x.to);
        if (s) return { ...STATES[s.state], hours: s.hours, note: s.note, until: p.to < 1440 ? clock(p.to) : "" };
        const next = slots.find((x) => x.from > min);
        return { key: "off", label: next ? `Sem atendimento agora: abre às ${clock(next.from)}` : "Sem atendimento a esta hora", hours: slots.map((x) => x.hours).join(", "), note: "", until: "" };
    }

    // Everything the page shows, by unit: { byUnit: { id: {...} }, summary, unmatched, updated, stale }
    function forUnits(parsed, units, now = Date.now()) {
        const out = {}, unmatched = new Set();
        const summary = { closed: 0, ref: 0 };
        if (!parsed) return { byUnit: out, summary, unmatched: [], updated: "", stale: false };
        const { date, min } = lisbonNow(now);
        const later = parsed.days.filter((d) => d > date);
        for (const sv of parsed.services) {
            const id = unitFor(sv, units || []);
            if (!id) { unmatched.add(sv.uls || sv.institution); continue; }
            const u = out[id] = out[id] || { hospitals: [], ahead: [], kinds: {} };
            let h = u.hospitals.find((x) => x.name === sv.institution);
            if (!h) u.hospitals.push(h = { name: sv.institution, services: [] });
            const today = sv.days[date];
            if (today) {
                const nowState = stateAt(today, min);
                const rest = today.filter((x) => x.from > min && STATES[x.state].key !== nowState.key).slice(0, 2)
                    .map((x) => ({ at: clock(x.from), ...STATES[x.state] }));
                const day = merge(today).map((x) => ({ hours: today.length === 1 ? hoursText(today[0].hours) : span(x), key: STATES[x.state].key, label: SHORT[STATES[x.state].key], now: x.from <= min && min < x.to }));
                // notes (the delivery room with no places…) with the hours they apply to
                const notes = [];
                for (const x of today.filter((y) => y.note)) {
                    const n = notes.find((y) => y.note === x.note);
                    if (n) n.hours.push(span(x)); else notes.push({ note: x.note, hours: [span(x)] });
                }
                h.services.push({ type: typeLabel(sv.type), kind: kind(sv.type), now: nowState, next: rest, today: day, notes });
                if (nowState.key === "closed" && today.some((x) => x.state === 2)) summary.closed++;
                if (nowState.key === "ref") summary.ref++;
                // each kind (general, paediatric, obstetric) at its best now, in plain words
                const k = kind(sv.type), cur = u.kinds[k];
                if (!cur || RANK[nowState.key] < RANK[cur.key]) u.kinds[k] = { key: nowState.key, label: ROW[nowState.key], until: nowState.until, opens: nowState.key === "off" ? (nowState.label.match(/\d{2}:\d{2}/) || [""])[0] : "", note: nowState.note };
            }
            for (const d of later) {
                const bad = (sv.days[d] || []).filter((x) => x.state === 2 || x.state === 4);
                if (!bad.length) continue;
                const closed = bad.every((x) => x.state === 2);
                u.ahead.push({ date: d, day: dayLabel(d), hospital: sv.institution, type: typeLabel(sv.type), key: closed ? "closed" : "ref",
                    label: closed ? "Fechada" : "Só doentes enviados pelo INEM", hours: bad.map((x) => hoursText(x.hours)).join(", ") });
            }
        }
        for (const u of Object.values(out)) {
            u.hospitals = u.hospitals.filter((h) => h.services.length).sort((a, b) => b.services.length - a.services.length || a.name.localeCompare(b.name, "pt"));
            for (const h of u.hospitals) h.services.sort((a, b) => RANK[b.now.key] - RANK[a.now.key] || a.type.localeCompare(b.type, "pt"));
            u.ahead.sort((a, b) => a.date.localeCompare(b.date) || a.hospital.localeCompare(b.hospital, "pt"));
            u.worst = u.hospitals.flatMap((h) => h.services).reduce((w, s) => (RANK[s.now.key] > RANK[w] ? s.now.key : w), "open");
            u.soon = soon(u.ahead);
        }
        return { byUnit: out, summary, unmatched: [...unmatched], updated: parsed.updated, stale: parsed.stale };
    }

    // The next days in a few lines: same service, same state, days together ("qua 23/12 a dom 27/12")
    function soon(ahead) {
        const groups = [];
        for (const a of ahead) {
            let g = groups.find((x) => x.type === a.type && x.key === a.key && x.hospital === a.hospital);
            if (!g) groups.push(g = { type: a.type, key: a.key, label: a.label, hospital: a.hospital, dates: [] });
            if (!g.dates.includes(a.date)) g.dates.push(a.date);
        }
        const next = (d) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
        for (const g of groups) {
            const runs = [];
            for (const d of g.dates.sort()) { const r = runs[runs.length - 1]; if (r && next(r[1]) === d) r[1] = d; else runs.push([d, d]); }
            g.when = runs.map(([a, b]) => (a === b ? dayLabel(a) : `${dayLabel(a)} a ${dayLabel(b)}`)).join(", ");
            g.first = g.dates[0];
        }
        return groups.sort((a, b) => a.first.localeCompare(b.first));
    }

    const api = { parse, hoursOf, hoursText, lisbonNow, dayLabel, typeLabel, kind, unitFor, stateAt, forUnits, soon, STATES };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else globalThis.UA_escalas = api;
})();
