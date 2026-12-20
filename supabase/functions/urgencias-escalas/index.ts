// Urgências Agora — relay for the SNS's official emergency schedules ("Escalas de Urgências do SNS").
//
// Source: the public report the SNS publishes at https://www.sns.gov.pt/servicos-de-urgencia-sns/
// (by SPMS, from the Sistema de Dados Mestre, updated by the health units). For today and the next
// six days: each hospital's emergency services, their hours, and their state (open; open, call SNS 24
// first; open, new paediatric model; only CODU/INEM referrals; closed). No open dataset carries it,
// so this reads the report's public data endpoint (Power BI "publish to web") — the same request the
// official page makes — at most once every 10 minutes, and every copy of the app reads this answer.
//
// Answer: { ok, at, updated, days: ["2026-12-20", …], services: [{ uls, institution, region, type,
//   days: { "2026-12-20": [[hours, stateId, note], …], … } }] }

const API = (Deno.env.get("ESCALAS_API") ?? "https://wabi-north-europe-api.analysis.windows.net/public/reports").replace(/\/+$/, "");
const KEY = Deno.env.get("ESCALAS_KEY") ?? "ef7ddfd9-bcad-4942-9dbe-f6863c3ff573"; // the report's public key (in the SNS page's link)
const FRESH = 10 * 60e3;   // one read every 10 minutes
const STALE = 3 * 3600e3;  // if the report fails, the last answer for up to 3 hours, marked stale

let cache: { at: number; body: Record<string, unknown> } | null = null;
let pending: Promise<Record<string, unknown>> | null = null;

const H = { "X-PowerBI-ResourceKey": KEY, "Content-Type": "application/json", Accept: "application/json" };
const str = (v: unknown, max = 160) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const COLS: [string, string][] = [["t", "ULS"], ["t", "Instituição"], ["t", "Region"], ["h", "EmergencyType"], ["h", "DateSk"], ["h", "Horário"], ["h", "Id Estado"], ["h", "Notas"], ["h", "RnHorario"], ["h", "DataAtualizacao"], ["t", "HospEmTypeId"]];

async function json(url: string, init: RequestInit = {}) {
    const res = await fetch(url, { ...init, headers: H, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${url.replace(API, "")}: HTTP ${res.status}`);
    return res.json();
}

// Power BI's compressed rows ("DSR"): each row lists only the values that changed; "R" marks the
// columns repeated from the row before, "Ø" the empty ones; text values are indexes into ValueDicts.
function decode(ds: Record<string, unknown>): unknown[][] {
    const rows = ((ds.PH as Record<string, unknown>[])?.[0]?.DM0 ?? []) as Record<string, unknown>[];
    const dicts = (ds.ValueDicts ?? {}) as Record<string, unknown[]>;
    let schema: { DN?: string }[] | null = null, prev: unknown[] = [];
    const out: unknown[][] = [];
    for (const r of rows) {
        if (Array.isArray(r.S)) schema = r.S as { DN?: string }[];
        if (!schema) continue;
        const C = Array.isArray(r.C) ? r.C : [], R = Number(r.R) || 0, N = Number(r["Ø"]) || 0;
        const cur = new Array(schema.length);
        let k = 0;
        for (let i = 0; i < schema.length; i++) {
            if (R & (1 << i)) cur[i] = prev[i];
            else if (N & (1 << i)) cur[i] = null;
            else {
                let v = C[k++];
                const dn = schema[i].DN;
                if (dn && typeof v === "number") v = dicts[dn]?.[v];
                cur[i] = v;
            }
        }
        prev = cur;
        out.push(cur);
    }
    return out;
}

async function build(): Promise<Record<string, unknown>> {
    const m = await json(`${API}/${KEY}/modelsAndExploration?preferReadOnlySession=true`);
    const model = m?.models?.[0], report = m?.exploration?.report;
    if (!model?.id || !model?.dbName) throw new Error("no model");
    const body = {
        version: "1.0.0",
        queries: [{
            Query: { Commands: [{ SemanticQueryDataShapeCommand: {
                Query: { Version: 2, From: [{ Name: "h", Entity: "Horários", Type: 0 }, { Name: "t", Entity: "Tipologias de Urgência (ULS)", Type: 0 }],
                    Select: COLS.map(([s, p]) => ({ Column: { Expression: { SourceRef: { Source: s } }, Property: p }, Name: `${s}.${p}` })) },
                Binding: { Primary: { Groupings: [{ Projections: COLS.map((_, i) => i) }] }, DataReduction: { DataVolume: 6, Primary: { Window: { Count: 30000 } } }, Version: 1 },
                ExecutionMetricsKind: 1 } }] },
            QueryId: "",
            ApplicationContext: { DatasetId: model.dbName, Sources: [{ ReportId: report?.objectId, VisualId: "urgencias-agora" }] }
        }],
        cancelQueries: [],
        modelId: model.id
    };
    const q = await json(`${API}/querydata?synchronous=true`, { method: "POST", body: JSON.stringify(body) });
    const ds = q?.results?.[0]?.result?.data?.dsr?.DS?.[0];
    if (!ds) throw new Error("no data");
    const rows = decode(ds);

    const byService = new Map<string, { uls: string; institution: string; region: string; type: string; days: Record<string, [string, number, string, number][]> }>();
    const days = new Set<string>();
    let updated = 0;
    for (const [uls, inst, region, type, day, hours, state, note, rn, upd, id] of rows) {
        const d = /^(\d{4})(\d{2})(\d{2})$/.exec(String(day));
        const s = Number(state);
        if (!d || !(s >= 1 && s <= 9) || !str(inst) || !str(type)) continue;
        const date = `${d[1]}-${d[2]}-${d[3]}`;
        days.add(date);
        if (typeof upd === "number" && upd > updated) updated = upd;
        const key = `${str(id)}|${str(inst)}|${str(type)}`;
        let sv = byService.get(key);
        if (!sv) byService.set(key, sv = { uls: str(uls), institution: str(inst), region: str(region, 40), type: str(type), days: {} });
        (sv.days[date] = sv.days[date] || []).push([str(hours, 20) || "-", s, str(note), Number(rn) || 0]);
    }
    if (byService.size < 20) throw new Error(`only ${byService.size} services`);
    const services = [...byService.values()].map((sv) => ({
        ...sv,
        days: Object.fromEntries(Object.entries(sv.days).map(([d, l]) => [d, l.sort((a, b) => a[3] - b[3] || a[0].localeCompare(b[0])).map(([h, s, n]) => [h, s, n])]))
    })).sort((a, b) => a.uls.localeCompare(b.uls, "pt") || a.institution.localeCompare(b.institution, "pt") || a.type.localeCompare(b.type, "pt"));
    return { ok: true, at: new Date().toISOString(), updated: updated ? new Date(updated).toISOString() : null, days: [...days].sort(), services };
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400" };
const reply = (body: unknown, status = 200, maxAge = 300) => new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff" }
});

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "GET") return reply({ ok: false, error: "GET only" }, 405, 0);
    if (cache && Date.now() - cache.at < FRESH) return reply(cache.body);
    try {
        pending = pending ?? build().finally(() => { pending = null; });
        const body = await pending;
        cache = { at: Date.now(), body };
        return reply(body);
    } catch (e) {
        console.error("[escalas]", e instanceof Error ? e.message : e);
        if (cache && Date.now() - cache.at < STALE) return reply({ ...cache.body, stale: true }, 200, 60);
        return reply({ ok: false, error: "schedules unavailable" }, 502, 0);
    }
});
