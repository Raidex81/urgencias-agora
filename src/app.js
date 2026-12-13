// Urgências Agora — the page: every public health unit's emergency services, by
// region, with favourites first; how busy each one is (from the SNS's open data);
// the live waiting times by triage colour (SPMS), when the relay has them;
// "Tempos agora" for the official page; and the update banner.
"use strict";
(function () {
    const api = window.ua;
    const $ = (sel, root = document) => root.querySelector(sel);

    // h("div.card", { onclick }, child, …): text is always text, never HTML
    function h(tag, attrs, ...kids) {
        const [name, ...cls] = tag.split(".");
        const el = document.createElement(name || "div");
        if (cls.length) el.className = cls.join(" ");
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v == null || v === false) continue;
            if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
            else if (k === "dataset") Object.assign(el.dataset, v);
            else el.setAttribute(k, v === true ? "" : v);
        }
        for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
        return el;
    }
    const fmt = (n) => new Intl.NumberFormat("pt-PT").format(n);
    const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
    const STAR = "★", STAR_OFF = "☆";

    let prefs = {}, data = null, live = null, query = "", region = "Todas", onlyFav = false, sort = "name";
    const setPref = (key, value) => { prefs[key] = value; api.invoke("ua-prefs-set", { key, value }); };
    const favs = () => new Set(prefs.favourites || []);

    function toast(text) {
        const t = h("div.toast", { role: "status" }, text);
        document.body.append(t);
        setTimeout(() => t.classList.add("gone"), 2600);
        setTimeout(() => t.remove(), 3200);
    }

    // ---- The live waiting times of a unit's hospitals (SPMS), when there are any ----
    function liveBlock(u) {
        const hs = live && live.byUnit && live.byUnit[u.id];
        if (!hs || !hs.length) return null;
        return h("div.live", null,
            h("p.live-title", null, "Espera média agora, por cor da triagem"),
            ...hs.map((x) => h("div.hosp", null,
                h("b.hosp-name", null, x.name),
                ...x.services.map((sv) => h(`div.lsvc${sv.old ? ".old" : ""}`, null,
                    h("div.lsvc-head", null, h("span", null, sv.emergency), h("span.muted", null, sv.old ? `dados antigos${sv.time ? `, das ${sv.time}` : ""}` : sv.time ? `às ${sv.time}` : "")),
                    h("div.tri", null, ...sv.colours.map((c) => h(`span.tc.${c.key}`, {
                        title: `${c.name}: espera média ${c.wait}${c.people != null ? `; ${c.people} ${c.people === 1 ? "pessoa" : "pessoas"} à espera` : ""}` },
                        h("b", null, c.wait.replace("≈ ", "")), c.people != null ? h("small", null, `${c.people} à espera`) : null))))))));
    }

    // ---- One unit ----
    function card(u, max) {
        const fav = favs().has(u.id);
        const share = max ? Math.max(4, Math.round((u.perDay / max) * 100)) : 0;
        return h("article.unit", { dataset: { id: u.id } },
            h("div.unit-head", null,
                h("div", null, h("h3", null, u.name), h("p.muted", null, u.region)),
                h(`button.star${fav ? ".on" : ""}`, { type: "button", title: fav ? "Tirar dos favoritos" : "Juntar aos favoritos", "aria-pressed": String(fav),
                    onclick: () => { const f = favs(); if (f.has(u.id)) f.delete(u.id); else f.add(u.id); setPref("favourites", [...f]); paint(); } }, fav ? STAR : STAR_OFF)),
            h("div.services", null, ...["Geral", "Pediátrica", "Obstétrica"].map((s) => h(`span.svc${u.services.includes(s) ? "" : ".off"}`, { title: u.services.includes(s) ? `Tem urgência ${s.toLowerCase()}` : `Sem urgência ${s.toLowerCase()} nos dados` }, s))),
            h("div.busy", null,
                h("div.busy-line", null, h("b", null, `≈ ${fmt(u.perDay)}`), h("span", null, " atendimentos por dia"), u.busy ? h(`span.pill.${u.busy === "Muito procurada" ? "hi" : u.busy === "Procurada" ? "mid" : "lo"}`, null, u.busy) : null),
                h("div.bar", { title: `Em ${data.monthLabel}: ${fmt(u.visits.total)} atendimentos${u.estimated ? " (média dos meses do ano)" : ""}` }, h("i", { style: `width:${share}%` }))),
            liveBlock(u),
            h("div.actions", null,
                h("button.btn.primary", { type: "button", title: "Abre a página oficial do SNS com os tempos de espera em direto",
                    onclick: () => { api.invoke("ua-official", u.name); toast(`Página oficial aberta. "${u.name}" está copiado: cole-o na pesquisa da página.`); } }, "Tempos agora"),
                h("button.btn", { type: "button", onclick: () => api.invoke("ua-open", u.maps) }, "Como chegar")));
    }

    // ---- The page ----
    function paint() {
        const root = $("#app");
        root.textContent = "";
        if (!data) { root.append(h("p.muted.loading", null, "A carregar as urgências…")); return; }
        const max = Math.max(...data.units.map((u) => u.perDay));
        const q = norm(query.trim());
        const f = favs();
        let list = data.units.filter((u) => (!q || norm(`${u.name} ${u.fullName} ${u.region}`).includes(q)) && (region === "Todas" || u.region === region) && (!onlyFav || f.has(u.id)));
        if (sort === "busy") list = list.slice().sort((a, b) => b.perDay - a.perDay);
        if (sort === "calm") list = list.slice().sort((a, b) => a.perDay - b.perDay);

        const search = h("input.search", { type: "search", placeholder: "Procurar uma unidade ou cidade…", value: query, "aria-label": "Procurar",
            oninput: (e) => { query = e.target.value; paint(); const s = $(".search"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
        const chips = h("div.chips", { role: "group", "aria-label": "Região" }, ...["Todas", ...data.regions].map((r) =>
            h(`button.chip${r === region ? ".on" : ""}`, { type: "button", "aria-pressed": String(r === region), onclick: () => { region = r; paint(); } }, r)));
        const tools = h("div.tools", null,
            h("label.check", null, h("input", { type: "checkbox", checked: onlyFav || null, onchange: (e) => { onlyFav = e.target.checked; paint(); } }), h("span", null, "Só favoritos")),
            h("select.sort", { "aria-label": "Ordenar", onchange: (e) => { sort = e.target.value; setPref("sort", sort); paint(); } },
                ...[["name", "Por nome"], ["busy", "Mais procuradas primeiro"], ["calm", "Menos procuradas primeiro"]].map(([v, l]) => h("option", { value: v, selected: v === sort || null }, l))));
        root.append(h("div.controls", null, search, chips, tools));

        // live data: not yet (until SPMS gives access)
        if (!live && !prefs.liveNoteSeen) root.append(h("aside.note", null,
            h("div", null, h("b", null, "Os tempos de espera em direto chegam numa próxima versão."),
                h("p", null, "Estamos a pedir aos Serviços Partilhados do Ministério da Saúde (SPMS) acesso aos dados oficiais. Até lá, “Tempos agora” abre a página oficial do SNS e copia o nome da unidade: basta colá-lo na pesquisa da página. O resto vem dos dados abertos do SNS: que urgências cada unidade tem e quanto é procurada.")),
            h("button.btn", { type: "button", onclick: () => { setPref("liveNoteSeen", true); paint(); } }, "Percebi")));

        if (!list.length) { root.append(h("p.muted.empty", null, onlyFav && !f.size ? "Ainda não tem favoritos: toque na estrela de uma unidade." : "Nenhuma unidade corresponde à pesquisa.")); return; }

        // favourites first (when not filtering by them), then by region in the order of the map
        const groups = [];
        if (!onlyFav && f.size && sort === "name") { const fl = list.filter((u) => f.has(u.id)); if (fl.length) groups.push(["Favoritos", fl]); }
        if (sort === "name") for (const r of data.regions) { const rl = list.filter((u) => u.region === r); if (rl.length) groups.push([r, rl]); }
        else groups.push([sort === "busy" ? "Mais procuradas primeiro" : "Menos procuradas primeiro", list]);
        for (const [title, l] of groups) root.append(h("section.group", null, h("h2", null, title, h("span.count", null, String(l.length))), h("div.grid", null, ...l.map((u) => card(u, max)))));
    }

    function foot(version) {
        const el = $("#foot");
        el.textContent = "";
        const from = data ? (data.from === "online" ? "atualizado agora" : data.from === "saved" ? (data.offline ? "sem internet: cópia guardada" : "cópia de hoje") : "sem internet: cópia que vem com a aplicação") : "";
        el.append(
            h("p", null, "Fonte: Portal da Transparência do SNS, “Atendimentos por Tipo de Urgência Hospitalar”", data ? ` (dados de ${data.monthLabel}; ${from})` : "", ". Os atendimentos por dia são a média do mês e servem para comparar unidades: não são o tempo de espera de agora."),
            live ? h("p", null, "Tempos de espera: Serviços Partilhados do Ministério da Saúde (SPMS), tempo médio de espera e pessoas à espera por cor da triagem de Manchester, atualizados pelos hospitais. A cor é dada na triagem, no hospital.") : null,
            h("p", null, "Esta aplicação não substitui aconselhamento médico. Em caso de emergência, ligue 112.", version ? ` · Urgências Agora ${version}` : ""));
    }

    // ---- Updates: they install by themselves when the app closes (Mac: a link to the download) ----
    function updates() {
        const bar = $("#update");
        const show = (...kids) => { bar.textContent = ""; bar.append(...kids); bar.hidden = false; };
        api.on("ua-update-available", ({ version }) => show(h("span.grow", null, `Já saiu a versão ${version} do Urgências Agora.`),
            h("button.btn.primary", { type: "button", onclick: () => api.invoke("ua-update-page") }, "Descarregar"),
            h("button.btn", { type: "button", onclick: () => { bar.hidden = true; } }, "Mais tarde")));
        const ready = (v) => show(h("span.grow", null, `A versão ${v || "nova"} está pronta. Instala-se sozinha quando fechar a aplicação.`),
            h("button.btn.primary", { type: "button", onclick: () => api.invoke("ua-update-install") }, "Reiniciar agora"),
            h("button.btn", { type: "button", onclick: () => { bar.hidden = true; } }, "Fechar"));
        api.on("ua-update-ready", (p) => ready(p && p.version));
        api.invoke("ua-update-ready-get").then((v) => { if (v) ready(v); }).catch(() => {});
    }

    (async function start() {
        updates();
        paint();
        prefs = (await api.invoke("ua-prefs-get")) || {};
        sort = ["name", "busy", "calm"].includes(prefs.sort) ? prefs.sort : "name";
        const version = await api.invoke("ua-version").catch(() => "");
        data = await api.invoke("ua-data").catch(() => null);
        paint();
        foot(version);
        // the live waiting times: now, then every 5 minutes while it stays open
        const refreshLive = async () => { const v = await api.invoke("ua-live").catch(() => null); if (JSON.stringify(v) !== JSON.stringify(live)) { live = v; paint(); foot(version); } };
        refreshLive();
        setInterval(refreshLive, 5 * 60e3);
        // once a day while it stays open
        setInterval(async () => { const d = await api.invoke("ua-data").catch(() => null); if (d) { data = d; paint(); foot(version); } }, 6 * 3600e3);
    })();
})();
