// Urgências Agora — the emergency services of Portugal's public hospitals, before
// you leave home: which ones each health unit (ULS) has, how busy each one is, a
// way to the official live waiting times, and SNS 24's number up front.
//
// Data: the SNS Transparency Portal's open data (lib/data.js), read once a day and
// kept for when there's no internet; a copy ships with the app. The live waiting
// times by triage colour come from SPMS's official interface (TEMS), through the
// app's relay, which holds SPMS's credentials (lib/tems.js). Until SPMS gives them,
// the relay says so and "Tempos agora" opens the official page. Which emergency services are
// open, closed or only for INEM referrals, today and in the next days, come from the SNS's
// official schedules ("Escalas de Urgências"), through a second relay (lib/escalas.js).
//
// It updates itself from its GitHub releases (you choose when to install).
"use strict";
const { app, BrowserWindow, ipcMain, shell, clipboard, Menu, session } = require("electron");
const { autoUpdater } = require("electron-updater");
const https = require("https");
const path = require("path");
const fs = require("fs");
const data = require("./lib/data");
const tems = require("./lib/tems");
const escalas = require("./lib/escalas");

const OFFICIAL = "https://tempos.min-saude.pt/urgencia";
// The relay for SPMS's live waiting times (supabase/functions/urgencias-tems in this repository)
const LIVE = "https://hblndwtdksnxlzlhiqir.supabase.co/functions/v1/urgencias-tems";
// The relay for the SNS's official emergency schedules (supabase/functions/urgencias-escalas)
const ESCALAS = "https://hblndwtdksnxlzlhiqir.supabase.co/functions/v1/urgencias-escalas";
let win = null;

if (!app.requestSingleInstanceLock()) app.quit();
else app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

// ---- Files in the app's data folder ------------------------------------------------------
const file = (name) => path.join(app.getPath("userData"), name);
const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return fallback; } };
function writeJson(p, v) { try { const t = `${p}.tmp`; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, p); } catch (e) { try { fs.writeFileSync(p, JSON.stringify(v)); } catch (err) { /* */ } } }

// ---- The open data: once a day, else the saved copy, else the one that ships ---------------
function getJson(url, timeout = 15000) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { "User-Agent": "UrgenciasAgora/1 (https://github.com/Raidex81/urgencias-agora)", Accept: "application/json" }, timeout }, (res) => {
            let body = "";
            res.on("data", (c) => { body += c; });
            res.on("end", () => { if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`)); try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
        });
        req.on("timeout", () => req.destroy(new Error("took too long")));
        req.on("error", reject);
    });
}
const DAY = 24 * 3600e3;
async function units({ fresh = false } = {}) {
    const saved = readJson(file("cache.json"), null);
    if (!fresh && saved && saved.month && Date.now() - (saved.at || 0) < DAY) return { ...saved, from: "saved" };
    try {
        const month = data.parseLatest(await getJson(data.latestMonthUrl()));
        if (!month) throw new Error("no month");
        // the counts run from January: the month before is needed to tell one month's visits
        const prev = data.previousMonth(month);
        const [json, before] = await Promise.all([getJson(data.recordsUrl(month)), prev ? getJson(data.recordsUrl(prev)) : Promise.resolve({ results: [] })]);
        const v = { at: Date.now(), month, results: json.results || [], previousMonth: prev, previous: before.results || [] };
        if (!v.results.length) throw new Error("no records");
        writeJson(file("cache.json"), v);
        return { ...v, from: "online" };
    } catch (e) {
        if (saved && saved.month) return { ...saved, from: "saved", offline: true };
        const snap = readJson(path.join(__dirname, "data", "snapshot.json"), { month: null, results: [] });
        return { at: null, month: snap.month, results: snap.results, previous: snap.previous || [], from: "built-in", offline: true };
    }
}
// Only the app's own page (its window, loaded from the app's files) may ask the main process for anything.
const fromApp = (event) => !!(win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame && /^file:\/\//i.test(event.senderFrame.url));
const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => (fromApp(event) ? fn(event, ...args) : null));
async function unitList(opts) {
    const v = await units(opts);
    return { v, list: data.normalize({ results: v.results }, v.month, { results: v.previous || [] }) };
}
handle("ua-data", async (event, q = {}) => {
    const { v, list } = await unitList({ fresh: !!(q && q.fresh) });
    return { month: v.month, monthLabel: data.monthLabel(v.month), at: v.at, from: v.from, offline: !!v.offline,
        units: list.map((u) => ({ ...u, busy: data.busyLabel(u.perDay, list), maps: data.mapsUrl(u) })), regions: data.REGION_ORDER };
});

// ---- The live waiting times: from the relay, at most every 4 minutes; never kept on disk ----
// (an old copy of a waiting time would be worse than none). The page is told which case it is:
// "pending" (SPMS hasn't given access yet), "down" (no answer now) or "ok" with the times.
let live = { at: 0, v: { state: "pending" } };
handle("ua-live", async () => {
    if (Date.now() - live.at < 4 * 60e3) return live.v;
    let v;
    try {
        const json = await getJson(LIVE, 15000);
        const parsed = tems.parse(json);
        if (json && json.ok === true && json.configured === false) v = { state: "pending" };
        else if (!parsed) v = { state: "down" };
        else {
            const { list } = await unitList();
            const m = tems.byUnit(parsed, list);
            if (m.unmatched.length) console.log("[live] hospitals with no unit:", m.unmatched.join("; "));
            v = { state: "ok", at: parsed.at, byUnit: Object.fromEntries(Object.entries(m.byUnit).map(([id, l]) => [id, l.map((i) => tems.display(i))])) };
        }
        live = { at: Date.now(), v };
    } catch (e) {
        live = { at: Date.now() - 3 * 60e3, v: { state: "down" } }; // no answer: try again in a minute
    }
    return live.v;
});

// ---- The official schedules: open, closed or only for INEM referrals, now and in the next days ----
// Read every 4 minutes at most; never kept on disk. An older copy is kept for a while only to be
// shown as "to confirm" (lib/escalas.js decides, from when it was read and refreshed), never as now.
let esc = { tried: 0, okAt: 0, raw: null };
handle("ua-escalas", async () => {
    if (Date.now() - esc.tried > 4 * 60e3) {
        esc.tried = Date.now();
        try {
            const raw = escalas.parse(await getJson(ESCALAS, 20000));
            if (!raw) throw new Error("no schedules");
            esc = { tried: Date.now(), okAt: Date.now(), raw };
        } catch (e) {
            esc.tried = Date.now() - 3 * 60e3; // try again in a minute
            if (Date.now() - esc.okAt > 6 * 3600e3) esc.raw = null;
        }
    }
    const { list } = await unitList();
    const v = escalas.forUnits(esc.raw, list, Date.now(), esc.okAt || Date.now());
    if (v.unmatched.length) console.log("[escalas] with no unit:", v.unmatched.join("; "));
    return v;
});

// ---- Favourites and choices --------------------------------------------------------------
handle("ua-prefs-get", () => readJson(file("prefs.json"), {}));
handle("ua-prefs-set", (event, { key, value } = {}) => {
    if (typeof key !== "string" || !/^[\w:.-]{1,40}$/.test(key) || ["__proto__", "constructor", "prototype"].includes(key) || JSON.stringify(value === undefined ? null : value).length > 20000) return false;
    const p = readJson(file("prefs.json"), {});
    if (value === null || value === undefined) delete p[key]; else p[key] = value;
    writeJson(file("prefs.json"), p);
    return true;
});

// ---- The official live waiting times: their own page, in a window of its own --------------
// The page keeps no address per hospital, so the unit's name goes on the clipboard to paste in its search.
let official = null;
handle("ua-official", (event, name) => {
    if (typeof name === "string" && name.length < 120) clipboard.writeText(name);
    if (official && !official.isDestroyed()) { official.show(); official.focus(); return true; }
    official = new BrowserWindow({ width: 1200, height: 900, title: "Tempos de espera (SNS)", autoHideMenuBar: true, parent: undefined,
        icon: path.join(__dirname, "build", process.platform === "win32" ? "icon.ico" : "icon.png"),
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    official.loadURL(OFFICIAL);
    // links that leave the official site open in the browser
    official.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: "deny" }; });
    // the official page stays on https (no file://, no custom schemes)
    official.webContents.on("will-navigate", (e, url) => { if (!/^https:\/\//i.test(url)) e.preventDefault(); });
    official.webContents.on("will-redirect", (e, url) => { if (!/^https:\/\//i.test(url)) e.preventDefault(); });
    official.on("closed", () => { official = null; });
    return true;
});
handle("ua-open", (event, url) => {
    if (typeof url === "string" && (/^https:\/\/(www\.)?google\.com\/maps\//i.test(url) || /^https:\/\/(github\.com|www\.sns24\.gov\.pt|transparencia\.sns\.gov\.pt)\//i.test(url))) shell.openExternal(url);
    return true;
});
handle("ua-version", () => app.getVersion());

// ---- Updates from GitHub releases: you see the new version and choose when to install ------
// Like Riftgate and Yliop: on Windows the update downloads in the background and installs itself,
// silently, when the app closes (or straight away with "Restart now"). A Mac build isn't signed, so
// macOS won't let it replace itself: there the banner links to the download.
const MANUAL = process.platform === "darwin";
autoUpdater.autoDownload = !MANUAL;
autoUpdater.autoInstallOnAppQuit = !MANUAL;
const tell = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };
let ready = null;
autoUpdater.on("update-available", (info) => { if (MANUAL) tell("ua-update-available", { version: info.version, manual: true }); });
autoUpdater.on("download-progress", (p) => tell("ua-update-progress", Math.round(p.percent)));
autoUpdater.on("update-downloaded", (info) => { ready = info.version; tell("ua-update-ready", { version: info.version }); });
autoUpdater.on("error", (err) => { console.error("[updater]", err.message || err); });
handle("ua-update-ready-get", () => ready);
handle("ua-update-download", () => autoUpdater.downloadUpdate().then(() => true).catch(() => false));
handle("ua-update-install", () => { autoUpdater.quitAndInstall(true, true); return true; });
handle("ua-update-page", () => shell.openExternal("https://github.com/Raidex81/urgencias-agora/releases/latest"));
function checkForUpdates(attempt = 1) {
    if (!app.isPackaged) return;
    autoUpdater.checkForUpdates().catch(() => { if (attempt < 3) setTimeout(() => checkForUpdates(attempt + 1), 15000 * attempt); });
}

// ---- The window -----------------------------------------------------------------------------
function createWindow() {
    win = new BrowserWindow({
        width: 1240, height: 860, minWidth: 820, minHeight: 600, backgroundColor: "#f4f7f6", title: "Urgências Agora", show: false, autoHideMenuBar: true,
        icon: path.join(__dirname, "build", process.platform === "win32" ? "icon.ico" : "icon.png"),
        webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win.loadFile(path.join(__dirname, "index.html"));
    win.once("ready-to-show", () => win.show());
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.on("closed", () => { win = null; });
    // UA_SMOKE=1 (the release check on GitHub): open the page, and quit with 1 if it has an error
    if (process.env.UA_SMOKE) {
        const errors = [];
        win.webContents.on("console-message", (e, level, message) => { if (level >= 3 && !/net::ERR|Failed to load resource/.test(message)) errors.push(message); });
        win.webContents.on("render-process-gone", () => errors.push("the page crashed"));
        win.webContents.on("did-fail-load", (e, code, desc, url) => errors.push(`page did not load: ${code} ${desc} ${url}`));
        win.webContents.on("preload-error", (e, p, err) => errors.push(`preload failed: ${err && err.message}`));
        // wait for the units (the open data can take a while to answer), up to 45 s
        win.webContents.once("did-finish-load", async () => {
            let n = 0;
            for (let t = 0; t < 45 && n < 10 && !errors.length; t++) {
                await new Promise((r) => setTimeout(r, 1000));
                n = await win.webContents.executeJavaScript("document.querySelectorAll('.unit').length").catch(() => 0);
            }
            await new Promise((r) => setTimeout(r, 2000)); // and a moment for the schedules to paint
            if (n < 10) errors.push(`only ${n} units on the page after 45 s`);
            console.log(errors.length ? `SMOKE FAILED\n${errors.join("\n")}` : `SMOKE OK: ${n} units, no error`);
            app.exit(errors.length ? 1 : 0);
        });
    }
}

app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId(app.isPackaged ? "com.raidex81.urgenciasagora" : "com.raidex81.urgenciasagora.dev");
    if (process.platform !== "darwin") Menu.setApplicationMenu(null);
    // neither the app nor the official page needs camera, microphone, location, notifications…: always no
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    createWindow();
    setTimeout(checkForUpdates, 5000);
    setInterval(checkForUpdates, 6 * 3600e3);
    app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
