// Urgências Agora — relay for SPMS's live emergency waiting times (TEMS, spec ET-RSE-WebAPI).
//
// Why a relay: SPMS's credentials can't ship inside a public desktop app (anyone could take
// them out). They live here, as this function's secrets, and every copy of the app reads
// the same cached answer: at most one round of calls to SPMS every 5 minutes, whatever the
// number of users. Read-only: it only calls the three TEMS GET resources.
//
// Secrets (set when SPMS sends the credentials):
//   TEMS_CLIENT_ID      required — without it the answer is { ok: true, configured: false }
//   TEMS_CLIENT_SECRET  only for "confidential" credentials (client_credentials grant);
//                       without it, the "public credentials" grant is used
//   TEMS_BASE           optional, default https://servicos.min-saude.pt/pds (Internet, production)
//
// Answer: { ok, configured, at, institutions: [{ id, name, district, lat, lon,
//   services: [{ emergency, queue, lastUpdate, colours: { red: { wait (s), people }, … } }] }] }

const BASE = (Deno.env.get("TEMS_BASE") ?? "https://servicos.min-saude.pt/pds").replace(/\/+$/, "");
const ID = Deno.env.get("TEMS_CLIENT_ID") ?? "";
const SECRET = Deno.env.get("TEMS_CLIENT_SECRET") ?? "";
const FRESH = 5 * 60e3;   // serve the same answer for 5 minutes
const STALE = 30 * 60e3;  // if SPMS fails, the last answer for up to 30 minutes, marked stale

let cache: { at: number; body: Record<string, unknown> } | null = null;
let pending: Promise<Record<string, unknown>> | null = null;
let token: { value: string; until: number } | null = null;

const COLOURS: [string, string][] = [["red", "Red"], ["orange", "Orange"], ["yellow", "Yellow"], ["green", "Green"], ["blue", "Blue"], ["grey", "Grey"]];
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : null);
const deg = (v: unknown) => { const n = typeof v === "string" ? Number(v.replace(",", ".")) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
const pick = (o: Record<string, unknown>, ...keys: string[]) => { for (const k of keys) if (o && o[k] !== undefined) return o[k]; return undefined; };

async function getToken(): Promise<string> {
    if (token && Date.now() < token.until) return token.value;
    const confidential = !!SECRET;
    const res = await fetch(`${BASE}/auth/oauth2/token`, {
        method: "POST",
        headers: {
            Authorization: `Basic ${btoa(confidential ? `${ID}:${SECRET}` : ID)}`,
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json"
        },
        body: new URLSearchParams({ grant_type: confidential ? "client_credentials" : "http://pds.min-saude.pt/auth/publicCredentials" }),
        signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) throw new Error(`token: HTTP ${res.status}`);
    const j = await res.json();
    if (!j || typeof j.access_token !== "string") throw new Error("token: no access_token");
    const life = Math.max(60, Math.min(Number(j.expires_in) || 3600, 24 * 3600));
    token = { value: j.access_token, until: Date.now() + (life - 60) * 1000 };
    return token.value;
}

async function get(path: string, retry = true): Promise<unknown> {
    const res = await fetch(`${BASE}${path}`, {
        headers: { Authorization: `Bearer ${await getToken()}`, Accept: "application/json" },
        signal: AbortSignal.timeout(10000)
    });
    if (res.status === 401 && retry) { token = null; return get(path, false); }
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const j = await res.json();
    return j && typeof j === "object" && "Result" in j ? (j as { Result: unknown }).Result : j;
}

async function build(): Promise<Record<string, unknown>> {
    const list = await get("/api/tems/institution");
    const institutions = (Array.isArray(list) ? list : [])
        .filter((i) => i && typeof i === "object" && pick(i, "ShareStandbyTimes", "ShareStandbyTime") !== false)
        .slice(0, 300) as Record<string, unknown>[];
    const out: Record<string, unknown>[] = [];
    // a few at a time, so SPMS isn't flooded
    for (let k = 0; k < institutions.length; k += 6) {
        const batch = await Promise.all(institutions.slice(k, k + 6).map(async (i) => {
            const id = num(i.Id);
            if (id === null) return null;
            try {
                const rows = await get(`/api/tems/standbyTime/${encodeURIComponent(String(id))}`);
                const services = (Array.isArray(rows) ? rows : []).slice(0, 12).map((r: Record<string, unknown>) => {
                    const colours: Record<string, { wait: number | null; people: number | null }> = {};
                    for (const [key, field] of COLOURS) {
                        const c = r && (r[field] as Record<string, unknown>);
                        if (c && typeof c === "object") colours[key] = { wait: num(c.Time), people: num(c.Length) };
                    }
                    const em = (r && r.Emergency) as Record<string, unknown> | undefined;
                    const q = (r && r.Queue) as Record<string, unknown> | undefined;
                    return { emergency: str(em && em.Description) || str(em && em.Code), queue: str(q && q.Description), lastUpdate: str(r && r.LastUpdate, 40), colours };
                }).filter((s) => Object.keys(s.colours).length);
                if (!services.length) return null;
                return { id: String(id), name: str(i.Name) || str(i.Description), district: str(i.District, 60), lat: deg(i.Latitude), lon: deg(i.Longitude), services };
            } catch (_e) { return null; }
        }));
        out.push(...batch.filter((x): x is NonNullable<typeof x> => !!x));
    }
    if (!out.length) throw new Error("no institution with times");
    return { ok: true, configured: true, at: new Date().toISOString(), institutions: out };
}

// the app's web version (raidex81.github.io) reads it from the browser: public data, GET only
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400" };
const reply = (body: unknown, status = 200, maxAge = 120) => new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff" }
});

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "GET") return reply({ ok: false, error: "GET only" }, 405, 0);
    if (!ID) return reply({ ok: true, configured: false }, 200, 600);
    if (cache && Date.now() - cache.at < FRESH) return reply(cache.body);
    try {
        pending = pending ?? build().finally(() => { pending = null; });
        const body = await pending;
        cache = { at: Date.now(), body };
        return reply(body);
    } catch (e) {
        console.error("[tems]", e instanceof Error ? e.message : e);
        if (cache && Date.now() - cache.at < STALE) return reply({ ...cache.body, stale: true }, 200, 60);
        return reply({ ok: false, configured: true, error: "SPMS unavailable" }, 502, 0);
    }
});
