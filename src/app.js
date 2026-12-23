// Urgências Agora — the page: every public health unit's emergency services, by
// region, with favourites first; how busy each one is (from the SNS's open data);
// which services are open, closed or only for INEM referrals, now and in the next days (the SNS's
// official schedules); the live waiting times by triage colour (SPMS), when the relay has them;
// "Tempos de espera" for the official page; and the update banner.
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

    let prefs = {}, data = null, live = null, esc = null, opened = new Set(), details = new Set(), query = "", region = "Todas", onlyFav = false, sort = "name";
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
        const hs = live && live.state === "ok" && live.byUnit && live.byUnit[u.id];
        if (!hs || !hs.length) return null;
        return h("div.live", null,
            h("p.live-title", null, "Espera média agora, por cor da triagem"),
            ...hs.map((x) => h("div.hosp", null,
                h("b.hosp-name", null, x.name),
                ...x.services.map((sv) => h(`div.lsvc${sv.old ? ".old" : ""}`, null,
                    h("div.lsvc-head", null, h("span", null, sv.emergency), h("span.muted", null, sv.old ? `dados antigos${sv.time ? `, das ${sv.time}` : ""}` : sv.time ? `às ${sv.time}` : "")),
                    // old figures are not shown as if they were now: only that there are none recent
                    sv.old ? h("p.muted.small", null, "Sem dados recentes deste serviço: confirme na página oficial ou ligue SNS 24.") :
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
        const current = esc.fresh && esc.fresh.current;
        return h(`div.esc${current ? "" : ".esc-old"}`, null,
            current ? null : h("p.kwhen.bad", null, `Última escala conhecida (${esc.fresh.updated || "sem data"}): pode já não estar certa. Confirme com o SNS 24.`),
            ...shown.map((x) => h("div.ehosp", null, e.hospitals.length > 1 ? h("b.ehosp-name", null, x.name) : null, ...x.services.map(svc))),
            rest || all ? h("button.more", { type: "button", onclick: () => { if (all) opened.delete(u.id); else opened.add(u.id); paint(); } },
                all ? "Mostrar menos" : `Mostrar ${rest === 1 ? "a outra urgência" : `as outras ${rest} urgências`} da unidade (${rest === 1 ? "aberta" : "abertas"})`) : null,
            e.ahead.length ? h("div.ahead", null, h("b", null, "Próximos dias"),
                ...e.ahead.slice(0, 5).map((a) => h(`p.st-${a.key}`, null, h("span.day", null, a.day), ` ${a.type}${e.hospitals.length > 1 ? ` (${a.hospital})` : ""}: ${lower(a.label)}${a.hours ? ` (${a.hours})` : ""}`)),
                e.ahead.length > 5 ? h("p.muted.small", null, `e mais ${e.ahead.length - 5}`) : null) : null);
    }
    // ---- The three kinds of emergency service, each on one line, in plain words ----
    const ICON = { open: "✓", call: "☎", ref: "!", closed: "✕", off: "✕", none: "–", has: "✓", unknown: "?" };
    function rows(u) {
        const e = esc && esc.byUnit && esc.byUnit[u.id];
        const out = [];
        for (const s of ["Geral", "Pediátrica", "Obstétrica"]) {
            let key, text, more = "";
            if (e) {
                const k = e.kinds[s];
                if (!k && !u.services.includes(s)) continue;
                if (!k) { key = "none"; text = "Não funciona hoje"; }
                else {
                    key = k.key; text = k.label;
                    if (k.opens) more = `Abre às ${k.opens}`;
                    else if (k.until && k.key !== "open") more = `Até às ${k.until}`;
                    if (k.note) more = more ? `${more} · ${k.note}` : k.note;
                }
            } else {
                if (!u.services.includes(s)) continue;
                key = "has"; text = "Tem urgência";
            }
            out.push(h(`div.krow.k-${key}`, null,
                h("span.kicon", { "aria-hidden": "true" }, ICON[key]),
                h("span.kname", null, s),
                h("span.kstate", null, text, more ? h("small", null, more) : null)));
        }
        if (!out.length) return null;
        // when this is from: on every card
        const f = esc && esc.fresh;
        const when = e && f ? (f.current ? h("p.kwhen", null, `Escala do SNS ${f.updated}`) : h("p.kwhen.bad", null, f.updated ? `Última escala do SNS: ${f.updated}. Pode já não estar certa.` : "Sem escala atual do SNS."))
            : !esc ? null : h("p.kwhen.bad", null, "Sem escala do SNS para esta unidade: confirme com o SNS 24.");
        return h("div.krows", null, ...out, when);
    }
    // the next days: closures and INEM-only, days together
    function soonBlock(u) {
        const e = esc && esc.byUnit && esc.byUnit[u.id];
        if (!e || !e.soon || !e.soon.length || !(esc.fresh && esc.fresh.current)) return null;
        const many = e.hospitals.length > 1;
        return h("div.soon", null, h("b", null, "Próximos dias"),
            ...e.soon.slice(0, 3).map((g) => h("p", null, `${g.type}${many ? ` (${g.hospital})` : ""}: ${lower(g.label)}, ${g.when}`)),
            e.soon.length > 3 ? h("p.muted", null, `e mais ${e.soon.length - 3} (ver horários)`) : null);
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

    // ---- One unit: name, the three kinds of service now, the next days, how busy, two big buttons ----
    function card(u, max) {
        const fav = favs().has(u.id);
        const share = max ? Math.max(4, Math.round((u.perDay / max) * 100)) : 0;
        const e = esc && esc.byUnit && esc.byUnit[u.id];
        const showing = details.has(u.id);
        return h("article.unit", { dataset: { id: u.id } },
            h("div.unit-head", null,
                h("div", null, h("h3", null, u.name), h("p.muted", null, u.region)),
                h(`button.star${fav ? ".on" : ""}`, { type: "button", title: fav ? "Tirar dos favoritos" : "Juntar aos favoritos", "aria-label": fav ? "Tirar dos favoritos" : "Juntar aos favoritos", "aria-pressed": String(fav),
                    onclick: () => { const f = favs(); if (f.has(u.id)) f.delete(u.id); else f.add(u.id); setPref("favourites", [...f]); paint(); } }, fav ? STAR : STAR_OFF)),
            rows(u),
            soonBlock(u),
            e ? h("button.toggle", { type: "button", "aria-expanded": String(showing), onclick: () => { if (showing) details.delete(u.id); else details.add(u.id); paint(); } },
                showing ? "Esconder horários ▴" : esc.fresh && esc.fresh.current ? "Ver horários de hoje ▾" : "Ver a última escala conhecida ▾") : null,
            showing ? escBlock(u) : null,
            h("div.busy", { title: `Em ${data.monthLabel}: ${fmt(u.visits.total)} atendimentos${u.estimated ? " (média dos meses do ano)" : ""}` },
                h("div.busy-line", null, h("span", null, `Movimento em ${data.monthLabel.replace(/ de \d{4}$/, "")}: `), h("b", null, `≈ ${fmt(u.perDay)} por dia`),
                    u.busy ? h(`span.pill.${u.busy === "Muito procurada" ? "hi" : u.busy === "Procurada" ? "mid" : "lo"}`, null, u.busy) : null),
                h("div.bar", null, h("i", { style: `width:${share}%` }))),
            liveBlock(u),
            h("div.actions", null,
                h("button.btn.primary", { type: "button", title: "Abre a página oficial do SNS com os tempos de espera em direto",
                    onclick: () => { api.invoke("ua-official", u.name); toast(`Página oficial aberta. "${u.name}" está copiado: cole-o na pesquisa da página.`); } }, "Tempos de espera"),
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
        root.append(infoBox());
        if (esc && esc.fresh && esc.fresh.current && (esc.summary.closed || esc.summary.ref)) {
            const parts = [esc.summary.closed && `${esc.summary.closed} ${esc.summary.closed === 1 ? "urgência fechada" : "urgências fechadas"}`,
                esc.summary.ref && `${esc.summary.ref} só para doentes enviados pelo INEM`].filter(Boolean);
            root.append(h("aside.alert", { role: "status" }, h("b", null, `Agora (escala do SNS ${esc.fresh.updated}): ${parts.join(" e ")}.`),
                h("span", null, " Veja em cada unidade. Antes de sair, ligue SNS 24 (808 24 24 24); numa emergência, 112.")));
        }

        if (!list.length) { root.append(h("p.muted.empty", null, onlyFav && !f.size ? "Ainda não tem favoritos: toque na estrela de uma unidade." : "Nenhuma unidade corresponde à pesquisa.")); return; }

        // favourites first (when not filtering by them), then by region in the order of the map
        const groups = [];
        if (!onlyFav && f.size && sort === "name") { const fl = list.filter((u) => f.has(u.id)); if (fl.length) groups.push(["Favoritos", fl]); }
        if (sort === "name") for (const r of data.regions) { const rl = list.filter((u) => u.region === r); if (rl.length) groups.push([r, rl]); }
        else groups.push([sort === "busy" ? "Mais procuradas primeiro" : "Menos procuradas primeiro", list]);
        for (const [title, l] of groups) root.append(h("section.group", null, h("h2", null, title, h("span.count", null, String(l.length))), h("div.grid", null, ...l.map((u) => card(u, max)))));
        // services the schedules list that the app can't place in a unit (a new or renamed hospital): shown, not dropped
        if (esc && esc.others && esc.others.length && !onlyFav && !q) root.append(h("section.group", null,
            h("h2", null, "Outras urgências nas escalas do SNS", h("span.count", null, String(esc.others.length))),
            h("p.muted", null, "Aparecem nas escalas oficiais, mas a aplicação ainda não as associa a uma unidade."),
            h("div.others", null, ...esc.others.map((o) => h(`div.krow.k-${o.key}`, null, h("span.kicon", { "aria-hidden": "true" }, ICON[o.key] || "•"),
                h("span.kname", null, o.type), h("span.kstate", null, o.label, h("small", null, `${o.institution}${o.uls && !/integrad/i.test(o.uls) ? ` (${o.uls})` : ""} · hoje: ${o.hours}`)))))));
    }

    // ---- What the information is, how fresh, and what it is not: always on screen ----
    function infoBox() {
        const lines = [];
        const f = esc && esc.fresh;
        if (f && f.current) lines.push(h("p.ok", null, h("b", null, "Escalas do SNS: "), `atualizadas ${f.updated}${f.ago ? ` (${f.ago})` : ""}. Podem mudar a qualquer momento.`));
        else lines.push(h("p.bad", null, h("b", null, "Escalas do SNS por confirmar: "),
            f && f.reasons.length ? `${f.reasons[0]}${f.updated && !/desde/.test(f.reasons[0]) ? ` (última atualização ${f.updated})` : ""}. ` : "",
            "Não confie no estado das urgências nesta aplicação: ligue SNS 24 antes de sair."));
        const ls = live && live.state;
        lines.push(ls === "ok" ? h("p", null, h("b", null, "Tempos de espera: "), `dados da SPMS${live.at ? ` recebidos às ${new Date(live.at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" })}` : ""}; cada serviço mostra a hora dos seus.`)
            : ls === "down" ? h("p", null, h("b", null, "Tempos de espera em direto: "), "indisponíveis de momento. O botão “Tempos de espera” abre a página oficial do SNS.")
            : h("p", null, h("b", null, "Tempos de espera em direto: "), "ainda não disponíveis nesta aplicação. Aguardamos autorização dos Serviços Partilhados do Ministério da Saúde (SPMS) para usar os dados oficiais. Até lá, o botão “Tempos de espera” abre a página oficial do SNS."));
        if (data) lines.push(h("p", null, h("b", null, "Movimento: "), `média de atendimentos por dia em ${data.monthLabel}, o mês mais recente publicado pelo SNS${data.offline ? " (sem internet: cópia guardada)" : ""}. Não é a espera de agora.`));
        lines.push(h("p.warn", null, "Esta aplicação só informa: não substitui o SNS 24 (808 24 24 24) nem o 112, e não diz se deve ir às urgências."));
        return h("aside.info", { "aria-label": "Sobre esta informação" }, ...lines);
    }

    function foot(version) {
        const el = $("#foot");
        el.textContent = "";
        const from = data ? (data.from === "online" ? "atualizado agora" : data.from === "saved" ? (data.offline ? "sem internet: cópia guardada" : "cópia de hoje") : "sem internet: cópia que vem com a aplicação") : "";
        el.append(...[
            h("p", null, "Fonte: Portal da Transparência do SNS, “Atendimentos por Tipo de Urgência Hospitalar”", data ? ` (dados de ${data.monthLabel}; ${from})` : "", ". Os atendimentos por dia são a média do mês e servem para comparar unidades: não são o tempo de espera de agora."),
            h("p", null, "Urgências abertas, fechadas ou referenciadas: Escalas de Urgências do SNS (SPMS), atualizadas pelas unidades de saúde", esc && esc.fresh && esc.fresh.updated ? ` (última atualização ${esc.fresh.updated})` : "", "."),
            live && live.state === "ok" ? h("p", null, "Tempos de espera: Serviços Partilhados do Ministério da Saúde (SPMS), tempo médio de espera e pessoas à espera por cor da triagem de Manchester, atualizados pelos hospitais. A cor é dada na triagem, no hospital.") : null,
            h("p", null, "Esta aplicação só informa: não substitui o SNS 24 (808 24 24 24), o 112 nem aconselhamento médico. Numa emergência, ligue 112.", version ? ` · Urgências Agora ${version}` : "")].filter(Boolean)); // (no "null" for the lines that don't apply)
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
        // back to the app (after sleep, or another window): read again at once, so nothing old stays as "now"
        document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshLive(); });
        window.addEventListener("focus", refreshLive);
        // once a day while it stays open
        setInterval(async () => { const d = await api.invoke("ua-data").catch(() => null); if (d) { data = d; paint(); foot(version); } }, 6 * 3600e3);
    })();
})();
