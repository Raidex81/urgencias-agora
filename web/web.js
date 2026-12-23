// Urgências Agora (web) — what the desktop app's main process does, in the browser.
// The page (src/app.js) is the same file as on the computer; it asks window.ua for its data.
// Open data straight from the SNS Transparency Portal; the official schedules and the live
// waiting times from the app's relays; favourites in this browser only (localStorage).
(function () {
    "use strict";
    const D = globalThis.UA_data, T = globalThis.UA_tems, E = globalThis.UA_escalas;
    const RELAY = "https://hblndwtdksnxlzlhiqir.supabase.co/functions/v1";
    const LIVE = `${RELAY}/urgencias-tems`, ESCALAS = `${RELAY}/urgencias-escalas`;
    const OFFICIAL = "https://tempos.min-saude.pt/urgencia";
    const VERSION = "web";
    const DAY = 24 * 3600e3;

    const getJson = (url, ms = 15000) => fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined, credentials: "omit", referrerPolicy: "no-referrer" })
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    const store = {
        get(k, fallback) { try { const v = localStorage.getItem(`ua:${k}`); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
        set(k, v) { try { localStorage.setItem(`ua:${k}`, JSON.stringify(v)); } catch (e) { /* private mode: nothing kept */ } }
    };

    // ---- The open data: once a day, else the saved copy, else the copy that ships with the page ----
    async function units({ fresh = false } = {}) {
        const saved = store.get("cache", null);
        if (!fresh && saved && saved.month && Date.now() - (saved.at || 0) < DAY) return { ...saved, from: "saved" };
        try {
            const month = D.parseLatest(await getJson(D.latestMonthUrl()));
            if (!month) throw new Error("no month");
            const prev = D.previousMonth(month);
            const [json, before] = await Promise.all([getJson(D.recordsUrl(month)), prev ? getJson(D.recordsUrl(prev)) : Promise.resolve({ results: [] })]);
            const v = { at: Date.now(), month, results: json.results || [], previousMonth: prev, previous: before.results || [] };
            if (!v.results.length) throw new Error("no records");
            store.set("cache", v);
            return { ...v, from: "online" };
        } catch (e) {
            if (saved && saved.month) return { ...saved, from: "saved", offline: true };
            const snap = await getJson("data/snapshot.json").catch(() => ({ month: null, results: [] }));
            return { at: null, month: snap.month, results: snap.results || [], previous: snap.previous || [], from: "built-in", offline: true };
        }
    }
    let listCache = null;
    async function unitList(opts) {
        const v = await units(opts);
        listCache = D.normalize({ results: v.results }, v.month, { results: v.previous || [] });
        return { v, list: listCache };
    }

    let live = { at: 0, v: { state: "pending" } }, esc = { tried: 0, okAt: 0, raw: null };
    const handlers = {
        "ua-data": async (q = {}) => {
            const { v, list } = await unitList({ fresh: !!(q && q.fresh) });
            return { month: v.month, monthLabel: D.monthLabel(v.month), at: v.at, from: v.from, offline: !!v.offline,
                units: list.map((u) => ({ ...u, busy: D.busyLabel(u.perDay, list), maps: D.mapsUrl(u) })), regions: D.REGION_ORDER };
        },
        "ua-live": async () => {
            if (Date.now() - live.at < 4 * 60e3) return live.v;
            let v;
            try {
                const json = await getJson(LIVE);
                const parsed = T.parse(json);
                if (json && json.ok === true && json.configured === false) v = { state: "pending" };
                else if (!parsed) v = { state: "down" };
                else {
                    const list = listCache || (await unitList()).list;
                    const m = T.byUnit(parsed, list);
                    v = { state: "ok", at: parsed.at, byUnit: Object.fromEntries(Object.entries(m.byUnit).map(([id, l]) => [id, l.map((i) => T.display(i))])) };
                }
                live = { at: Date.now(), v };
            } catch (e) { live = { at: Date.now() - 3 * 60e3, v: { state: "down" } }; }
            return live.v;
        },
        // an older copy is kept for a while only to be shown as "to confirm" (lib/escalas.js decides)
        "ua-escalas": async () => {
            if (Date.now() - esc.tried > 4 * 60e3) {
                esc.tried = Date.now();
                try {
                    const raw = E.parse(await getJson(ESCALAS, 20000));
                    if (!raw) throw new Error("no schedules");
                    esc = { tried: Date.now(), okAt: Date.now(), raw };
                } catch (e) {
                    esc.tried = Date.now() - 3 * 60e3;
                    if (Date.now() - esc.okAt > 6 * 3600e3) esc.raw = null;
                }
            }
            const list = listCache || (await unitList()).list;
            return E.forUnits(esc.raw, list, Date.now(), esc.okAt || Date.now());
        },
        "ua-prefs-get": () => store.get("prefs", {}),
        "ua-prefs-set": ({ key, value } = {}) => {
            if (typeof key !== "string" || !/^[\w:.-]{1,40}$/.test(key) || ["__proto__", "constructor", "prototype"].includes(key)) return false;
            const p = store.get("prefs", {});
            if (value === null || value === undefined) delete p[key]; else p[key] = value;
            store.set("prefs", p);
            return true;
        },
        // opened at once, in the tap itself (later, the browser would block it)
        "ua-official": (name) => {
            if (typeof name === "string" && name.length < 120 && navigator.clipboard) navigator.clipboard.writeText(name).catch(() => {});
            window.open(OFFICIAL, "_blank", "noopener");
            return true;
        },
        "ua-open": (url) => {
            if (typeof url === "string" && (/^https:\/\/(www\.)?google\.com\/maps\//i.test(url) || /^https:\/\/(github\.com|www\.sns24\.gov\.pt|transparencia\.sns\.gov\.pt)\//i.test(url))) window.open(url, "_blank", "noopener");
            return true;
        },
        "ua-version": () => VERSION,
        // the web version is always the latest: nothing to install
        "ua-update-ready-get": () => null,
        "ua-update-download": () => false,
        "ua-update-install": () => false,
        "ua-update-page": () => false
    };

    window.ua = {
        invoke: (ch, ...args) => {
            const fn = handlers[ch];
            if (!fn) return Promise.reject(new Error(`Not allowed: ${ch}`));
            try { return Promise.resolve(fn(...args)); } catch (e) { return Promise.reject(e); }
        },
        on: () => {}
    };

    // works without internet after the first visit (the page's own files)
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
