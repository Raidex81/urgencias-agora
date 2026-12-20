// The only file with Electron access on the page's side: a short, fixed list of what the page may ask for.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

const INVOKE = new Set(["ua-data", "ua-live", "ua-escalas", "ua-prefs-get", "ua-prefs-set", "ua-official", "ua-open", "ua-version", "ua-update-download", "ua-update-install", "ua-update-page", "ua-update-ready-get"]);
const LISTEN = new Set(["ua-update-available", "ua-update-progress", "ua-update-ready", "ua-update-error"]);

contextBridge.exposeInMainWorld("ua", {
    invoke: (ch, ...args) => (INVOKE.has(ch) ? ipcRenderer.invoke(ch, ...args) : Promise.reject(new Error(`Not allowed: ${ch}`))),
    on: (ch, fn) => { if (LISTEN.has(ch)) ipcRenderer.on(ch, (e, payload) => fn(payload)); }
});
