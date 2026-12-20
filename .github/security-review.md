# Security review log

Kept by the weekly security upkeep. Each CodeQL finding (or deeper-review item) is listed once with the decision, so later weeks do not redo the same work. Findings are identified by rule + file (line numbers move).

| Date | Finding | Decision |
|---|---|---|
| 2026-12-07 | CodeQL: no findings | — |
| 2026-12-07 | Deeper review (main.js, preload.js, index.html CSP, fuses, links, stored data) | Was already good: sandbox + contextIsolation, no nodeIntegration, preload allowlist, strict CSP, fuses on (grantFileProtocolExtraPrivileges kept true), will-navigate blocked, window.open denied, ua-open allowlist anchored. Hardened in 1.0.5: every IPC call must come from the app's own window (file://); camera/mic/location/notification permission requests always refused (app and official SNS page); the official SNS window may only navigate/redirect to https; prefs keys __proto__/constructor/prototype refused. |
| 2026-12-13 | New: live waiting times (TEMS) | SPMS credentials never ship in the app: kept as secrets of a relay (supabase/functions/urgencias-tems), GET only, read-only TEMS calls, one cached answer per 5 min, SPMS errors not passed on. App reads the relay from the main process only (new IPC ua-live, same file:// sender check), validates and caps every field (lib/tems.js), shows text only (never HTML), never stores live times on disk. |
| 2026-12-18 | CodeQL week 51 | 0 findings. |
| 2026-12-18 | Edge Function urgencias-tems (new, verify_jwt off) | Reviewed: GET only, fixed SPMS URLs (only institution ids from SPMS's own answer, encoded), credentials stay in the function's secrets, answers cached 5 min; not a proxy. |
| 2026-12-20 | New: official schedules (Escalas de Urgências) and the web version | Schedules read by a second relay (GET only, public report data, one read per 10 min, CORS for GET only, stale answer at most 3 h and marked); the app validates and caps every field (lib/escalas.js) and shows text only; schedules never stored on disk. Web version (docs/app): strict CSP (scripts from itself only; connects only to the SNS open data and the two relays), no cookies or accounts, favourites in localStorage, links opened with noopener, no-referrer. TEMS relay: CORS for GET only. |
