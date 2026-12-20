// Urgências Agora — the page: every public health unit's emergency services, by
// region, with favourites first; how busy each one is (from the SNS's open data);
// which services are open, closed or only for INEM referrals, now and in the next days (the SNS's
// official schedules); the live waiting times by triage colour (SPMS), when the relay has them;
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

    let prefs = {}, data = null, live = null, esc = null, opened = new Set(), query = "", region = "Todas", onlyFav = false, sort = "name";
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

    // ---- Today's official schedule of a unit's emergency services (SNS), when there is one ----
    const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
    const DOT = { open: "●", call: "▲", ref: "▼", closed: "✕", off: "○" };
    function escBlock(u) {
        const e = esc && esc.byUnit && esc.byUnit[u.id];
        if (!e || !e.hospitals.length) return null;
        // the main hospital always, and the others when something isn't simply open; the rest on request
        const all = opened.has(u.id);
        const shown = e.hospitals.filter((x, i) => all || i === 0 || x.services.some((sv) => sv.now.key !== "open"));
        const rest = e.hospitals.length - shown.length;
        const svc = (sv) => h(`div.esvc.st-${sv.now.key}`, null,
            h("span.dot", { "aria-hidden": "true" }, DOT[sv.now.key] || "●"),
            h("span.etype", null, sv.type),
            h("span.estate", null, sv.now.label, sv.now.until && sv.now.key !== "open" ? ` até às ${sv.now.until}` : "",
                sv.now.note ? h("small.enote", null, `Agora: ${lower(sv.now.note)}`) : null,
                // today's full hours: one line, or one per period with its state (the current one marked)
                sv.today.length === 1 ? h("small.ehours", null, `Hoje: ${sv.today[0].hours}`)
                    : h("span.eday", null, ...sv.today.map((x) => h(`small.ehours.st-${x.key}${x.now ? ".now" : ""}`, null, `${x.hours}: ${x.label}`))),
                ...sv.notes.map((n) => h("small.ehours", null, `${n.note}: ${n.hours.join(", ")}`))));
        return h(`div.esc${["ref", "closed", "off"].includes(e.worst) ? ".esc-warn" : ""}`, null,
            h("p.esc-title", null, "Agora, segundo as escalas do SNS"),
            ...shown.map((x) => h("div.ehosp", null, e.hospitals.length > 1 ? h("b.ehosp-name", null, x.name) : null, ...x.services.map(svc))),
            rest || all ? h("button.more", { type: "button", onclick: () => { if (all) opened.delete(u.id); else opened.add(u.id); paint(); } },
                all ? "Mostrar menos" : `Mostrar ${rest === 1 ? "a outra urgência" : `as outras ${rest} urgências`} da unidade (${rest === 1 ? "aberta" : "abertas"})`) : null,
            e.ahead.length ? h("div.ahead", null, h("b", null, "Próximos dias"),
                ...e.ahead.slice(0, 5).map((a) => h(`p.st-${a.key}`, null, h("span.day", null, a.day), ` ${a.type}${e.hospitals.length > 1 ? ` (${a.hospital})` : ""}: ${lower(a.label)}${a.hours ? ` (${a.hours})` : ""}`)),
                e.ahead.length > 5 ? h("p.muted.small", null, `e mais ${e.ahead.length - 5}`) : null) : null);
    }
    // the kinds of emergency service, with how they are now (when the schedules say)
    function kindChip(u, s) {
        const e = esc && esc.byUnit && esc.byUnit[u.id];
        const has = u.services.includes(s);
        if (!e) return h(`span.svc${has ? "" : ".off"}`, { title: has ? `Tem urgência ${s.toLowerCase()}` : `Sem urgência ${s.toLowerCase()} nos dados` }, s);
        const k = e.kinds[s];
        if (!k) return h("span.svc.off", { title: `Sem urgência ${s.toLowerCase()} nas escalas de hoje` }, s);
        const tip = { open: "aberta agora", call: "aberta agora: ligue antes ao SNS 24", ref: "agora só para doentes enviados pelo INEM", closed: "fechada agora", off: "sem atendimento a esta hora" }[k];
        return h(`span.svc.st-${k}`, { title: `Urgência ${s.toLowerCase()}: ${tip}` }, s);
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
            h("div.services", null, ...["Geral", "Pediátrica", "Obstétrica"].map((s) => kindChip(u, s))),
            escBlock(u),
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

        // what the schedules say right now, across the country
        if (esc && (esc.summary.closed || esc.summary.ref)) {
            const parts = [esc.summary.closed && `${esc.summary.closed} ${esc.summary.closed === 1 ? "urgência fechada" : "urgências fechadas"}`,
                esc.summary.ref && `${esc.summary.ref} só para doentes enviados pelo INEM`].filter(Boolean);
            root.append(h("aside.alert", { role: "status" }, h("b", null, `Agora: ${parts.join(" e ")}.`),
                h("span", null, " Veja em cada unidade. Antes de sair, ligue SNS 24 (808 24 24 24); numa emergência, 112.")));
        }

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
        el.append(...[
            h("p", null, "Fonte: Portal da Transparência do SNS, “Atendimentos por Tipo de Urgência Hospitalar”", data ? ` (dados de ${data.monthLabel}; ${from})` : "", ". Os atendimentos por dia são a média do mês e servem para comparar unidades: não são o tempo de espera de agora."),
            esc ? h("p", null, "Urgências abertas, fechadas ou referenciadas: Escalas de Urgências do SNS (SPMS), atualizadas pelas unidades de saúde",
                esc.updated ? ` (última atualização às ${new Date(esc.updated).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" })}${esc.stale ? "; sem ligação às escalas há algum tempo" : ""})` : "", ".") : null,
            live ? h("p", null, "Tempos de espera: Serviços Partilhados do Ministério da Saúde (SPMS), tempo médio de espera e pessoas à espera por cor da triagem de Manchester, atualizados pelos hospitais. A cor é dada na triagem, no hospital.") : null,
            h("p", null, "Esta aplicação não substitui aconselhamento médico. Em caso de emergência, ligue 112.", version ? ` · Urgências Agora ${version}` : "")].filter(Boolean)); // (no "null" for the lines that don't apply)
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
        const refreshLive = async () => {
            const [v, s] = await Promise.all([api.invoke("ua-live").catch(() => null), api.invoke("ua-escalas").catch(() => null)]);
            if (JSON.stringify([v, s]) !== JSON.stringify([live, esc])) { live = v; esc = s; paint(); foot(version); }
        };
        refreshLive();
        setInterval(refreshLive, 5 * 60e3);
        // once a day while it stays open
        setInterval(async () => { const d = await api.invoke("ua-data").catch(() => null); if (d) { data = d; paint(); foot(version); } }, 6 * 3600e3);
    })();
})();
