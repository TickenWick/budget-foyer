// Verrou Face ID à l'ouverture : une clé d'accès (WebAuthn) liée à cet iPhone, vérifiée par Face ID.
// Il protège l'écran de l'appli sur ce téléphone ; les données restent protégées par le mot de passe et le code à 6 chiffres.
(function () {
  const K = "bf.faceid", RELOCK = 60e3;
  const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const cid = () => { try { return localStorage.getItem(K) } catch (_) { return null } };
  let el = null, busy = false, hiddenAt = 0;
  const root = document.documentElement;
  // l'écran reste masqué tant que le verrou n'est pas levé (aussi dans l'aperçu des applis ouvertes)
  const st = document.createElement("style");
  st.textContent = "html.bf-hide .wrap,html.bf-hide .bnav,html.bf-hide .sheet{visibility:hidden}#lockScr{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:var(--bg,#F3F5F8);color:var(--ink,#111);padding:24px;text-align:center;font-family:inherit}#lockScr .in{display:grid;gap:14px;justify-items:center;max-width:320px}#lockScr .ic{font-size:52px;line-height:1}#lockScr .m{min-height:1.2em;font-size:14px;opacity:.75}";
  document.head.appendChild(st);
  function msg(t) { const m = el && el.querySelector(".m"); if (m) m.textContent = t }
  function show() {
    if (!cid() || el) return;
    root.classList.add("bf-hide");
    el = document.createElement("div"); el.id = "lockScr"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Appli verrouillée");
    el.innerHTML = '<div class="in"><div class="ic" aria-hidden="true">🔒</div><h2 style="margin:0">Budget du foyer</h2><p class="m">Touche l\u2019écran pour ouvrir avec Face ID</p><button class="btn primary" id="lockGo" type="button">Déverrouiller avec Face ID</button><button class="btn small ghost" id="lockOut" type="button">Se déconnecter</button></div>';
    (document.body || root).appendChild(el);
    el.querySelector("#lockOut").onclick = () => { try { localStorage.removeItem(K) } catch (_) {} hide(); try { S.auth.signOut() } catch (_) { location.reload() } };
    el.addEventListener("click", e => { if (!e.target.closest("#lockOut")) unlock(true) });
  }
  function hide() { if (el) { el.remove(); el = null } root.classList.remove("bf-hide") }
  async function unlock(byTap) {
    if (busy || !el) return; busy = true; if (byTap) msg("");
    try {
      const r = await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: "public-key", id: unb64(cid()) }], userVerification: "required", timeout: 60000 } });
      const ad = new Uint8Array(r.response.authenticatorData);
      if (b64(r.rawId) !== cid() || !(ad[32] & 4)) throw new Error("uv");  // Face ID (ou le code de l'iPhone) a bien été vérifié
      hide();
    } catch (e) { if (byTap) msg("Face ID n’a pas abouti. Touche l’écran pour réessayer.") }
    busy = false;
  }
  document.addEventListener("visibilitychange", () => {
    if (!cid()) return;
    if (document.hidden) { hiddenAt = Date.now(); root.classList.add("bf-hide") }
    else if (!el) { if (Date.now() - hiddenAt > RELOCK) show(); else root.classList.remove("bf-hide") }
  });
  window.BF_lock = {
    supported: () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext),
    enabled: () => !!cid(),
    async enable() {
      const c = await navigator.credentials.create({ publicKey: {
        rp: { name: "Budget du foyer" }, user: { id: rnd(16), name: "Verrou Budget du foyer", displayName: "Verrou Budget du foyer" },
        challenge: rnd(32), pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none" } });
      localStorage.setItem(K, b64(c.rawId));
    },
    disable() { try { localStorage.removeItem(K) } catch (_) {} hide() },
    lock: show
  };
  if (cid()) { if (document.body) show(); else document.addEventListener("DOMContentLoaded", show) }
})();
