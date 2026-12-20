// Points the download buttons at the files of the latest release (GitHub's public API).
// Without an answer, every button still opens the latest release's page.
"use strict";
(function () {
    var ua = navigator.userAgent || "";
    var isMac = /Macintosh|Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua);
    var isWin = /Windows/.test(ua);
    var isPhone = /Android|iPhone|iPad|iPod|Mobile/.test(ua);
    var mine = isWin ? "dl-win" : isMac ? "dl-mac-arm" : null;
    if (isPhone) {
        // a computer app: say so, instead of a download a phone can't use
        var b = document.getElementById("main-download");
        // on a phone: the web version, straight away
        b.href = "app/"; b.textContent = "Abrir a aplicação";
        document.getElementById("main-note").textContent = "Funciona no browser do telemóvel. Para a ter no ecrã principal: menu do browser › Adicionar ao ecrã principal.";
        const g = document.getElementById("open-web"); g.href = "#transferir"; g.textContent = "Versão para computador";
    }
    if (mine) document.getElementById(mine).classList.add("mine");

    var mb = function (n) { return (n / 1048576).toFixed(0) + " MB"; };
    fetch("https://api.github.com/repos/Raidex81/urgencias-agora/releases/latest", { headers: { Accept: "application/vnd.github+json" } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (rel) {
            if (!rel || !Array.isArray(rel.assets)) return;
            var ok = function (u) { return typeof u === "string" && u.indexOf("https://github.com/Raidex81/urgencias-agora/releases/download/") === 0; };
            var find = function (re) { return rel.assets.filter(function (a) { return re.test(a.name) && ok(a.browser_download_url); })[0]; };
            var set = function (id, a, label) {
                if (!a) return;
                var el = document.getElementById(id);
                el.href = a.browser_download_url;
                el.querySelector(".file").textContent = label + " · " + mb(a.size);
            };
            var win = find(/Setup-[\d.]+\.exe$/), arm = find(/arm64\.dmg$/), intel = find(/x64\.dmg$/);
            set("dl-win", win, "Instalador .exe");
            set("dl-mac-arm", arm, ".dmg para chip Apple");
            set("dl-mac-intel", intel, ".dmg para Intel");
            var v = String(rel.tag_name || "").replace(/^v/, "");
            if (/^[\d.]+$/.test(v)) document.getElementById("version").textContent = "Versão " + v + ", diretamente do GitHub.";
            var main = document.getElementById("main-download");
            if (isPhone) return;
            if (isWin && win) { main.href = win.browser_download_url; main.textContent = "Transferir para Windows"; }
            else if (isMac) { main.href = "#transferir"; main.textContent = "Transferir para Mac"; }
        })
        .catch(function () { /* the release page links stay */ });
})();
