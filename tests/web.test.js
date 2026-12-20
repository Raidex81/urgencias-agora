// the web version (docs/app) is the app's current files: run "node scripts/build-web.js" after a change
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { files, OUT } = require("../scripts/build-web");
for (const f of files()) {
    const p = path.join(OUT, f.to);
    assert.ok(fs.existsSync(p), `docs/app/${f.to} is missing: run node scripts/build-web.js`);
    assert.ok(fs.readFileSync(p).equals(f.content), `docs/app/${f.to} is out of date: run node scripts/build-web.js`);
}
console.log("web: ok");
