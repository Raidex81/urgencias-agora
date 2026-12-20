// Urgências Agora — builds the web version (docs/app, served by GitHub Pages) from the app's own files:
// the same page (src/app.js, src/style.css) and modules (lib/), with web/ standing in for the main process.
//   node scripts/build-web.js          writes docs/app
//   require("./build-web").files()    what it would write (tests/web.test.js checks docs/app matches)
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "docs", "app");

const COPY = [
    ["web/index.html", "index.html"], ["web/web.js", "web.js"], ["web/web.css", "web.css"], ["web/manifest.webmanifest", "manifest.webmanifest"],
    ["web/icon-192.png", "icon-192.png"], ["web/icon-512.png", "icon-512.png"],
    ["src/app.js", "src/app.js"], ["src/style.css", "src/style.css"], ["src/icon-128.png", "src/icon-128.png"],
    ["lib/data.js", "lib/data.js"], ["lib/tems.js", "lib/tems.js"], ["lib/escalas.js", "lib/escalas.js"],
    ["data/snapshot.json", "data/snapshot.json"]
];

function files() {
    const out = COPY.map(([from, to]) => ({ to, content: fs.readFileSync(path.join(ROOT, from)) }));
    // the offline copy is renewed whenever any file changes
    const hash = crypto.createHash("sha256");
    for (const f of out) hash.update(f.to).update(f.content);
    const version = `${require(path.join(ROOT, "package.json")).version}-${hash.digest("hex").slice(0, 10)}`;
    out.push({ to: "sw.js", content: Buffer.from(fs.readFileSync(path.join(ROOT, "web", "sw.js"), "utf8").replace("__VERSION__", version)) });
    return out;
}

if (require.main === module) {
    fs.rmSync(OUT, { recursive: true, force: true });
    for (const f of files()) {
        const p = path.join(OUT, f.to);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, f.content);
    }
    console.log(`docs/app: ${files().length} files`);
}
module.exports = { files, OUT };
