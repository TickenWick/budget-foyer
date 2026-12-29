// Budget du foyer : lien avec Enable Banking (lecture seule des comptes).
// Fonction Supabase « bank ». La clé privée Enable Banking reste ici, dans les secrets de Supabase :
//   EB_APP_ID       identifiant de l'application Enable Banking
//   EB_PRIVATE_KEY  contenu du fichier .pem téléchargé chez Enable Banking
// Chaque appel vérifie que la personne est connectée et membre du foyer (les règles RLS de la base s'appliquent).

const EB = "https://api.enablebanking.com";
// seule l'appli peut appeler la fonction depuis un navigateur (EB_ORIGINS pour en ajouter, séparées par des virgules)
const ORIGINS = ["https://tickenwick.github.io"];
const corsFor = (req: Request, env: Env) => {
  const ok = [...ORIGINS, ...(env.get("EB_ORIGINS") || "").split(",").map(s => s.trim()).filter(Boolean)];
  const o = req.headers.get("Origin") || "";
  return { "Access-Control-Allow-Origin": ok.includes(o) ? o : ok[0], "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS" };
};

type Env = { get(k: string): string | undefined };

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

let keyCache: { pem: string; key: CryptoKey } | null = null;
async function signer(pem: string) {
  if (keyCache && keyCache.pem === pem) return keyCache.key;
  if (/BEGIN RSA PRIVATE KEY/.test(pem)) throw new Fail("La clé doit être au format « BEGIN PRIVATE KEY » (fichier .pem d'Enable Banking).", 500);
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  keyCache = { pem, key };
  return key;
}
async function ebToken(env: Env) {
  const app = env.get("EB_APP_ID"), pem = env.get("EB_PRIVATE_KEY");
  if (!app || !pem) throw new Fail("La fonction n'est pas configurée : ajoute EB_APP_ID et EB_PRIVATE_KEY dans les secrets Supabase.", 500);
  const iat = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "RS256", kid: app.trim() }));
  const body = b64url(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat, exp: iat + 3600 }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signer(pem.replace(/\\n/g, "\n")), new TextEncoder().encode(head + "." + body));
  return head + "." + body + "." + b64url(sig);
}

class Fail extends Error { status: number; constructor(msg: string, status = 400) { super(msg); this.status = status; } }

export async function handle(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const CORS = corsFor(req, env);
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method !== "POST") throw new Fail("Méthode non prise en charge.", 405);
    const SB = (env.get("SUPABASE_URL") || "").replace(/\/$/, "");
    const auth = req.headers.get("Authorization") || "";
    const apikey = req.headers.get("apikey") || env.get("SUPABASE_ANON_KEY") || "";
    if (!SB || !/^Bearer\s+\S+/.test(auth)) throw new Fail("Connexion requise.", 401);
    const ebBase = (env.get("EB_API") || EB).replace(/\/$/, "");

    // base de données avec les droits de la personne connectée (RLS)
    const db = async (path: string, init: RequestInit = {}) => {
      const r = await fetchFn(SB + path, { ...init, headers: { apikey, Authorization: auth, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
      const t = await r.text();
      if (!r.ok) throw new Fail("Base de données : " + (t.slice(0, 200) || r.status), r.status === 401 ? 401 : 500);
      return t ? JSON.parse(t) : null;
    };
    const user = await (async () => {
      const r = await fetchFn(SB + "/auth/v1/user", { headers: { apikey, Authorization: auth } });
      if (!r.ok) throw new Fail("Session expirée : reconnecte-toi.", 401);
      return await r.json();
    })();
    const mem = await db(`/rest/v1/household_members?select=household_id&user_id=eq.${encodeURIComponent(user.id)}`);
    if (!mem?.length) throw new Fail("Tu n'es pas membre du foyer.", 403);
    const hid: string = mem[0].household_id;

    // Enable Banking ; la personne est présente : on transmet son adresse IP et son navigateur (les banques limitent sinon à quelques lectures par jour)
    const psu: Record<string, string> = {};
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    if (ip) psu["Psu-Ip-Address"] = ip;
    const ua = req.headers.get("x-psu-user-agent") || req.headers.get("user-agent");
    if (ua) psu["Psu-User-Agent"] = ua;
    const eb = async (path: string, init: RequestInit = {}, withPsu = false) => {
      const r = await fetchFn(ebBase + path, { ...init, headers: { Authorization: "Bearer " + (await ebToken(env)), "Content-Type": "application/json", ...(withPsu ? psu : {}), ...(init.headers || {}) } });
      const t = await r.text();
      let d: any = null; try { d = t ? JSON.parse(t) : null; } catch (_) { d = { message: t }; }
      if (!r.ok) {
        const m = String(d?.message || d?.detail || d?.error || r.status);
        if (r.status === 401 && /session|expired|revoked|consent/i.test(m)) throw new Fail("L'accord avec la banque a expiré : relie la banque à nouveau.", 409);
        if (/interacting with aspsp|aspsp.*(unavailable|error)/i.test(m)) throw new Fail("La banque ne répond pas pour l'instant (elle limite aussi le nombre de lectures par jour) : réessaie plus tard.", 502);
        if (r.status === 429) throw new Fail("La banque limite le nombre de lectures : réessaie plus tard.", 429);
        throw new Fail("Enable Banking : " + m.slice(0, 200), 502);
      }
      return d;
    };

    const body = await req.json().catch(() => ({}));
    const a = String(body.action || "");

    if (a === "banks") {
      const d = await eb(`/aspsps?country=${encodeURIComponent(body.country || "FR")}&psu_type=personal&service=AIS`);
      return json({ banks: (d?.aspsps || []).map((x: any) => ({ name: x.name, country: x.country, logo: x.logo || null, maxDays: x.maximum_consent_validity ? Math.floor(x.maximum_consent_validity / 86400) : null })) });
    }

    if (a === "start") {
      const name = String(body.bank || ""), country = String(body.country || "FR");
      const redirect = String(body.redirect || "");
      if (!name || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(redirect)) throw new Fail("Banque ou adresse de retour manquante.");
      const days = Math.max(1, Math.min(180, +body.days || 180));
      const d = await eb("/auth", { method: "POST", body: JSON.stringify({
        access: { valid_until: new Date(Date.now() + days * 864e5).toISOString() },
        aspsp: { name, country }, state: String(body.state || crypto.randomUUID()), redirect_url: redirect, psu_type: "personal",
      }) }, true);
      return json({ url: d.url });
    }

    if (a === "finish") {
      const code = String(body.code || "");
      if (!code) throw new Fail("Code de retour de la banque manquant.");
      const s = await eb("/sessions", { method: "POST", body: JSON.stringify({ code }) }, true);
      // selon les banques, la liste des comptes arrive avec la session, ou seulement en la relisant (identifiants seuls)
      let accs: any[] = (s.accounts || []).filter((x: any) => x && typeof x === "object" && x.uid);
      let status = "";
      if (!accs.length && s.session_id) {
        const g = await eb(`/sessions/${encodeURIComponent(s.session_id)}`, {}, true).catch(() => null);
        status = g?.status || "";
        const data: any[] = g?.accounts_data || [];
        const uids: string[] = [...(s.accounts || []), ...(g?.accounts || [])].map((x: any) => typeof x === "string" ? x : x?.uid).filter(Boolean);
        for (const uid of [...new Set(uids)]) {
          const d = data.find((x: any) => x?.uid === uid) || {};
          const det = await eb(`/accounts/${encodeURIComponent(uid)}/details`, {}, true).catch(() => null);
          accs.push({ ...d, ...(det || {}), uid, identification_hash: det?.identification_hash || d.identification_hash });
        }
      }
      if (!accs.length) throw new Fail("La banque n'a partagé aucun compte" + (status ? ` (accord : ${status})` : "") + ". En mode gratuit, Enable Banking ne donne accès qu'aux comptes déjà reliés dans son Control Panel (« Activate by linking accounts ») : vérifie que ce compte y figure, puis recommence. À la banque, coche bien tes comptes si elle te le demande.");
      const until = s.access?.valid_until || null;
      const rows = accs.map((x: any) => {
        const iban = String(x.account_id?.iban || x.account_id?.other?.identification || "");
        const fr = /^FR\d{2}\d{10}(\w{11})\d{2}$/.exec(iban.replace(/\s+/g, ""));
        return { household_id: hid, created_by: user.id, aspsp_name: s.aspsp?.name || String(body.bank || ""), aspsp_country: s.aspsp?.country || String(body.country || "FR"),
          session_id: s.session_id, account_uid: x.uid, acct_key: x.identification_hash || (iban ? "iban:" + iban : "uid:" + x.uid),
          acct_no: fr ? fr[1] : null, label: x.name || x.product || x.details || null, iban_tail: iban ? iban.slice(-4) : null,
          currency: x.currency || null, valid_until: until };
      });
      // si un compte de l'appli était déjà associé à ce compte bancaire (renouvellement), on garde l'association
      const saved = await db("/rest/v1/bank_links?on_conflict=household_id,created_by,acct_key", { method: "POST", headers: { Prefer: "return=representation,resolution=merge-duplicates" }, body: JSON.stringify(rows) });
      return json({ links: saved.map(clean) });
    }

    if (a === "list") {
      // chacun ne voit que les banques qu'il a reliées lui-même
      const l = await db(`/rest/v1/bank_links?household_id=eq.${hid}&created_by=eq.${encodeURIComponent(user.id)}&order=created_at`);
      return json({ links: l.map(clean) });
    }

    const link = async () => {
      const id = String(body.id || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Fail("Compte bancaire inconnu.");
      const l = await db(`/rest/v1/bank_links?id=eq.${id}&household_id=eq.${hid}&created_by=eq.${encodeURIComponent(user.id)}`);
      if (!l?.length) throw new Fail("Compte bancaire inconnu.", 404);
      return l[0];
    };

    if (a === "map") {
      const l = await link();
      const acc = body.account == null ? null : String(body.account).slice(0, 100);
      const r = await db(`/rest/v1/bank_links?id=eq.${l.id}`, { method: "PATCH", body: JSON.stringify({ account_id: acc }) });
      return json({ link: clean(r[0]) });
    }

    if (a === "sync") {
      const l = await link();
      const from = /^\d{4}-\d\d-\d\d$/.test(body.from || "") ? body.from : new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
      const uid = encodeURIComponent(l.account_uid);
      const tx: any[] = [];
      let ck = "", pages = 0;
      do {
        const d = await eb(`/accounts/${uid}/transactions?date_from=${from}${ck ? "&continuation_key=" + encodeURIComponent(ck) : ""}`, {}, true);
        tx.push(...(d.transactions || []));
        ck = d.continuation_key || "";
      } while (ck && ++pages < 30);
      // certaines banques ne donnent les opérations en attente que si on les demande
      if (body.pending && !tx.some(t => t.status && t.status !== "BOOK")) {
        try {
          const d = await eb(`/accounts/${uid}/transactions?date_from=${from}&transaction_status=PDNG`, {}, true);
          const key = (t: any) => t.entry_reference || [t.booking_date || t.transaction_date, t.transaction_amount?.amount, JSON.stringify(t.remittance_information)].join("|");
          const have = new Set(tx.map(key));
          for (const t of d.transactions || []) if (t.status !== "BOOK" && !have.has(key(t))) tx.push({ ...t, status: t.status || "PDNG" });
        } catch (_) { /* facultatif */ }
      }
      let balance: { v: number; date: string } | null = null;
      try {
        const b = await eb(`/accounts/${uid}/balances`, {}, true);
        const list: any[] = b.balances || [];
        // le solde le plus récent (un solde de clôture peut dater de plusieurs jours) ; à date égale : comptabilisé avant disponible
        const rank = ["ITBD", "CLBD", "XPCD", "OTHR", "ITAV", "CLAV"], r = (x: any) => { const i = rank.indexOf(x.balance_type); return i < 0 ? 9 : i };
        const pick = list.slice().sort((x, y) => String(y.reference_date || "9999").localeCompare(String(x.reference_date || "9999")) || r(x) - r(y))[0];
        if (pick) balance = { v: +pick.balance_amount.amount, date: (pick.reference_date || new Date().toISOString()).slice(0, 10) };
      } catch (_) { /* le solde est facultatif */ }
      const conv = (t: any, pend: boolean) => {
        const amt = Math.abs(+t.transaction_amount?.amount || 0) * (t.credit_debit_indicator === "DBIT" ? -1 : 1);
        const rem = (Array.isArray(t.remittance_information) ? t.remittance_information : [t.remittance_information]).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        const who = (t.credit_debit_indicator === "DBIT" ? t.creditor?.name : t.debtor?.name) || "";
        const label = rem || who || t.bank_transaction_code?.description || "Opération";
        // une opération en attente (achat carte à débit différé…) n'a pas encore de date de comptabilisation : on garde celle de l'achat
        const date = pend ? (t.transaction_date || t.value_date || t.booking_date) : (t.booking_date || t.value_date || t.transaction_date);
        return { date: String(date || "").slice(0, 10), label, extra: who && !rem.includes(who) ? who : "", amount: Math.round(amt * 100) / 100, currency: t.transaction_amount?.currency || "EUR", ref: t.entry_reference || null };
      };
      const ok = (o: any) => /^\d{4}-\d\d-\d\d$/.test(o.date) && o.amount && o.currency === "EUR";
      const ops = tx.filter(t => (t.status || "BOOK") === "BOOK").map(t => conv(t, false)).filter(ok);
      // en attente (carte à débit différé) : envoyées à part, l'appli ne les enregistre pas comme dépenses
      const pending = tx.filter(t => t.status && t.status !== "BOOK" && t.status !== "CNCL" && t.status !== "RJCT").map(t => conv(t, true)).filter(ok);
      await db(`/rest/v1/bank_links?id=eq.${l.id}`, { method: "PATCH", body: JSON.stringify({ last_sync: new Date().toISOString() }) });
      return json({ ops, pending, balance, from });
    }

    if (a === "remove") {
      const l = await link();
      const others = await db(`/rest/v1/bank_links?select=id&session_id=eq.${encodeURIComponent(l.session_id)}&id=neq.${l.id}`);
      if (!others.length) { try { await eb(`/sessions/${encodeURIComponent(l.session_id)}`, { method: "DELETE" }); } catch (_) { /* déjà expirée */ } }
      await db(`/rest/v1/bank_links?id=eq.${l.id}`, { method: "DELETE" });
      return json({ ok: true });
    }

    throw new Fail("Action inconnue.");
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail("Erreur inattendue : " + String((e as Error)?.message || e).slice(0, 200), 500);
    return json({ error: f.message }, f.status);
  }
}
// ce qui part vers l'appli : jamais l'identifiant de session bancaire
function clean(l: any) {
  const { session_id: _s, created_by: _c, ...rest } = l || {};
  return rest;
}

// @ts-ignore Deno (Supabase Edge Functions)
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve((req: Request) => handle(req, Deno.env));
