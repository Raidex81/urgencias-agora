# Security review log

Kept by the weekly security upkeep. Each CodeQL finding (or deeper-review item) is listed once with the decision, so later weeks do not redo the same work. Findings are identified by rule + file (line numbers move).

| Date | Finding | Decision |
|---|---|---|
| 2026-12-07 | CodeQL: no findings | — |
| 2026-12-07 | Deeper review (main.js, preload.js, index.html CSP, fuses, links, stored data) | Was already good: sandbox + contextIsolation, no nodeIntegration, preload allowlist, strict CSP, fuses on (grantFileProtocolExtraPrivileges kept true), will-navigate blocked, window.open denied, ua-open allowlist anchored. Hardened in 1.0.5: every IPC call must come from the app's own window (file://); camera/mic/location/notification permission requests always refused (app and official SNS page); the official SNS window may only navigate/redirect to https; prefs keys __proto__/constructor/prototype refused. |
