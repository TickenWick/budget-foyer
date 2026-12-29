/* frame-guard : l'appli ne s'affiche jamais dans un cadre d'un autre site */
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.self.location.href; } catch (_) {} }
/* mise à jour automatique : à chaque ouverture (et retour dans l'appli) on regarde s'il y a une nouvelle version ;
 * si oui, elle s'installe et l'appli se recharge toute seule, sauf si tu es en train de saisir (elle attend alors le prochain retour) */
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) (function () {
  var sw = navigator.serviceWorker, had = !!sw.controller, fresh = Date.now(), waiting = false;
  sw.register("sw.js").then(function (reg) {
    var check = function () { reg.update().catch(function () {}); };
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(); });
    setInterval(check, 30 * 60 * 1000);
  }).catch(function () {});
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    fresh = Date.now(); if (waiting) location.reload();
  });
  sw.addEventListener("controllerchange", function () {
    if (!had) { had = true; return; } // toute première installation : rien à recharger
    // le code est déjà pris sur le réseau à l'ouverture : si la page tourne déjà avec la nouvelle version, pas de rechargement
    var asked = false, go = function () {
      var el = document.activeElement, typing = el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      if (Date.now() - fresh < 20000 && !typing) location.reload(); else waiting = true;
    };
    var t = setTimeout(go, 1500);
    sw.addEventListener("message", function (m) {
      if (asked || !m.data || !m.data.swVersion) return; asked = true; clearTimeout(t);
      if (m.data.swVersion === "bf-" + window.BF_VERSION) return; go();
    });
    if (sw.controller) sw.controller.postMessage("version");
  });
})();
/* Budget du foyer : couche de stockage.
 * Remplace window.claude.use("db") de l'appli d'origine par Supabase, avec exactement la même interface :
 *   db.collection(nom).onSnapshot(cb) / .limit(n) / .where(champ,"in",liste).get() / .add(données)
 *   db.doc("collection/id").set(données) / .update(partiel) / .delete() / .onSnapshot(cb)
 * update() fusionne en profondeur (les sous-objets sont fusionnés, les tableaux remplacés), comme l'original.
 * Les données sont gardées en mémoire et dans localStorage : l'appli s'ouvre hors ligne avec les derniers chiffres.
 */
(function(){
"use strict";
const isObj=v=>v&&typeof v==="object"&&!Array.isArray(v);
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
function deepMerge(a,b){if(!isObj(a)||!isObj(b))return clone(b);const o={...a};for(const k of Object.keys(b))o[k]=isObj(a[k])&&isObj(b[k])?deepMerge(a[k],b[k]):clone(b[k]);return o}
const rid=()=>{const c="abcdefghijklmnopqrstuvwxyz0123456789";let s="";const r=crypto.getRandomValues(new Uint8Array(20));for(const x of r)s+=c[x%36];return s};
const COLS=["recurring","accounts","months","expenses","goals","settings"];

/* ---------- vie privée : à qui appartient chaque donnée (null = commun) ---------- */
const OWNERS=["quentin","juliette"];
function ownerOf(col,id,data){const sfx=String(id).split("~")[1];
  if(col==="months"||col==="settings")return OWNERS.includes(sfx)?sfx:null;
  if(!data)return null;
  // achat payé avec le compte de l'un pour l'autre (Juliette sur la carte de Quentin) : les deux le voient
  if(col==="expenses"&&OWNERS.includes(data.payer)&&data.account&&typeof window!=="undefined"&&window.BF_accOwner){const ao=window.BF_accOwner(data.account);if(OWNERS.includes(ao)&&ao!==data.payer)return null}
  if(col==="expenses"||col==="recurring"||col==="goals")return OWNERS.includes(data.payer)?data.payer:null;
  if(col==="accounts"){if(OWNERS.includes(data.owner))return data.owner;if(data.owner==="commun"||data.kind==="joint")return null;return "quentin"}
  return null}
// un mois = une fiche commune « 2026-12 » + une fiche privée par personne « 2026-12~quentin » (revenu, salaire, charges et prélèvements perso)
function splitMonth(d,me){const W=me==="juliette"?"j":"q";const sh={},mine={};
  for(const[k,v]of Object.entries(d||{})){
    if(k==="rev"||k==="inc"){if(isObj(v)&&v[W]!==undefined)mine[k]={[W]:v[W]};continue}
    if(k==="items"&&Array.isArray(v)){sh.items=v.filter(i=>+i.c>0).map(i=>({name:i.name,cat:i.cat,c:+i.c,q:0,j:0}));
      mine.items=v.filter(i=>+i[W]>0).map(i=>({name:i.name,cat:i.cat,c:0,q:W==="q"?+i.q:0,j:W==="j"?+i.j:0}));continue}
    if(k==="paid"&&isObj(v)){const a={},b={};for(const[id,x]of Object.entries(v)){if(x&&OWNERS.includes(x.o)){if(x.o===me)b[id]=x}else a[id]=x}
      if(Object.keys(a).length)sh.paid=a;if(Object.keys(b).length)mine.paid=b;continue}
    sh[k]=v}
  return{sh,mine}}
// les deux fiches réunies, telles que l'appli les utilise
function mergeMonths(docs){const out={};
  for(const d of docs.filter(d=>!d.id.includes("~")))out[d.id]=d.data();
  for(const d of docs.filter(d=>d.id.includes("~"))){const k=d.id.split("~")[0],p=d.data()||{},m=out[k]||(out[k]={});
    if(p.rev)m.rev={...(m.rev||{}),...p.rev};if(p.inc)m.inc={...(m.inc||{}),...p.inc};if(p.paid)m.paid={...(m.paid||{}),...p.paid};
    if(Array.isArray(p.items)&&p.items.length)m.items=[...(m.items||[]),...p.items];
    for(const[x,v]of Object.entries(p))if(!(x in m))m[x]=v}
  return out}

class StoreError extends Error{constructor(code,msg){super(msg||code);this.code=code}}

/* ---------- magasin de documents (indépendant du serveur) ---------- */
class Store{
  constructor(backend,cacheKey,me){
    this.b=backend;this.key=cacheKey;this.me=me||null;this.cols={};COLS.forEach(c=>this.cols[c]=new Map());
    this.subs=new Map();this.docSubs=new Map();this.loaded=false;this.localSeq=1e15;this.dirty=new Set();
    this.hold=()=>false;this.status="init";this.onStatus=()=>{};
  }
  /* --- lecture --- */
  _docs(col){return [...(this.cols[col]||new Map()).entries()].sort((a,b)=>a[1].seq-b[1].seq||(a[0]<b[0]?-1:1))
    .map(([id,v])=>({id,exists:true,data:()=>clone(v.data)}))}
  _snap(col){const docs=this._docs(col);return{docs,size:docs.length,empty:!docs.length,forEach:f=>docs.forEach(f)}}
  _docSnap(col,id){const v=(this.cols[col]||new Map()).get(id);return{id,exists:!!v,data:()=>v?clone(v.data):undefined}}
  /* --- notifications : regroupées, et retenues pendant la saisie dans un champ --- */
  _touch(col){this.dirty.add(col);this._schedule()}
  _schedule(){if(this._t)return;this._t=setTimeout(()=>{this._t=null;this.flush()},0)}
  flush(force){if(!this.loaded||!this.dirty.size)return;if(!force&&this.hold()){return}
    // ordre de livraison : les charges fixes en dernier, car leur arrivée déclenche la clôture automatique du mois
    // écoulé, qui a besoin des réglages, des comptes et des mois déjà chargés
    const ORDER=["settings","accounts","months","goals","expenses","recurring"];
    const cols=[...this.dirty].sort((a,b)=>ORDER.indexOf(a)-ORDER.indexOf(b));this.dirty.clear();
    for(const col of cols){
      for(const cb of this.subs.get(col)||[])try{cb(this._snap(col))}catch(e){console.error(e)}
      for(const[path,set]of this.docSubs){const[c,id]=path.split("/");if(c!==col)continue;for(const cb of set)try{cb(this._docSnap(c,id))}catch(e){console.error(e)}}
    }
    this._persist();
  }
  _persist(){if(!this.key)return;clearTimeout(this._pt);this._pt=setTimeout(()=>{try{
    const o={};for(const c of COLS)o[c]=[...this.cols[c].entries()].map(([id,v])=>[id,v.seq,v.data]);
    localStorage.setItem(this.key,JSON.stringify({at:Date.now(),cols:o}))}catch(_){}},800)}
  _restore(){if(!this.key)return false;try{const raw=localStorage.getItem(this.key);if(!raw)return false;const o=JSON.parse(raw);
    for(const c of COLS)this.cols[c]=new Map((o.cols[c]||[]).map(([id,seq,data])=>[id,{seq,data}]));return true}catch(_){return false}}
  _setStatus(s){this.status=s;try{this.onStatus(s)}catch(_){}}
  /* --- démarrage --- */
  async init(){
    if(this._restore()){this.loaded=true;COLS.forEach(c=>this.dirty.add(c));this._schedule()}
    await this.refresh();
    if(this.b.subscribe)this.b.subscribe(ev=>this._remote(ev),s=>this._setStatus(s));
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")this.refresh()});
    window.addEventListener("online",()=>this.refresh());
  }
  async refresh(){
    try{const rows=await this.b.loadAll();
      const next={};COLS.forEach(c=>next[c]=new Map());
      for(const r of rows)if(next[r.collection]&&this._vis(r.collection,r.id,r.data||{}))next[r.collection].set(r.id,{seq:+r.seq||0,data:r.data||{}});
      for(const c of COLS){if(!this.loaded||JSON.stringify([...this.cols[c]])!==JSON.stringify([...next[c]])){this.cols[c]=next[c];this.dirty.add(c)}}
      this.loaded=true;this._setStatus("online");this._schedule();
      if(this.b.resubscribe)this.b.resubscribe();
    }catch(e){console.warn("refresh",e);this._setStatus(navigator.onLine===false?"offline":"error");
      if(!this.loaded){this.loaded=true;COLS.forEach(c=>this.dirty.add(c));this._schedule()}}
  }
  _remote(ev){const m=this.cols[ev.collection];if(!m)return;
    if(ev.type==="delete"){if(m.delete(ev.id))this._touch(ev.collection);return}
    if(!this._vis(ev.collection,ev.id,ev.data)){if(m.delete(ev.id))this._touch(ev.collection);return}
    const cur=m.get(ev.id);if(cur&&JSON.stringify(cur.data)===JSON.stringify(ev.data)&&cur.seq===ev.seq)return;
    m.set(ev.id,{seq:ev.seq??cur?.seq??++this.localSeq,data:ev.data});this._touch(ev.collection)}
  /* --- écriture : appliquée tout de suite à l'écran, puis envoyée ; annulée si le serveur refuse --- */
  async _guard(fn){
    if(navigator.onLine===false){await this.refresh().catch(()=>{});throw new StoreError("offline")}
    try{return await fn()}catch(e){console.warn(e);await this.refresh();throw e instanceof StoreError?e:new StoreError(/quota|limit|size/i.test(e&&e.message||"")?"quota_exceeded":"write_failed",e&&e.message)}
  }
  _vis(col,id,data){const o=ownerOf(col,id,data);return !this.me||!o||o===this.me}
  _put(col,id,data,seq){const m=this.cols[col];
    // donnée confiée à l'autre : elle disparaît d'ici
    if(!this._vis(col,id,data)){if(m.delete(id))this._touch(col);return}
    const cur=m.get(id);m.set(id,{seq:seq??cur?.seq??++this.localSeq,data});this._touch(col)}
  _row(col,id,data){return{collection:col,id,data,owner:ownerOf(col,id,data)}}
  // un mois écrit d'un bloc est rangé en deux fiches (commune et privée)
  _rows(col,id,data){if(col!=="months"||String(id).includes("~")||!this.me)return[this._row(col,id,data)];
    const{sh,mine}=splitMonth(data,this.me);const out=[this._row(col,id,sh)];if(Object.keys(mine).length)out.push(this._row(col,id+"~"+this.me,mine));return out}
  async set(col,id,data){const rows=this._rows(col,id,clone(data));rows.forEach(r=>this._put(r.collection,r.id,r.data));
    return this._guard(async()=>{const r=await this.b.upsert(rows);this._applySeq(r)})}
  async update(col,id,patch){
    const parts=col==="months"&&!String(id).includes("~")&&this.me?(({sh,mine})=>[[id,sh],[id+"~"+this.me,mine]])(splitMonth(patch,this.me)).filter(([,p])=>Object.keys(p).length):[[id,patch]];
    for(const[i,p]of parts){const cur=this.cols[col].get(i);this._put(col,i,deepMerge(cur?cur.data:{},p))}
    return this._guard(async()=>{for(const[i,p]of parts){const cur=this.cols[col].get(i);const full=deepMerge(cur?cur.data:{},p);
      const d=await this.b.patch(col,i,clone(p),ownerOf(col,i,full));if(d)this._put(col,i,d);else if(this.cols[col].delete(i))this._touch(col)}})}
  async remove(col,id){const ids=[id];if(col==="months"&&!String(id).includes("~")&&this.me)ids.push(id+"~"+this.me);
    let ch=false;for(const i of ids)if(this.cols[col].delete(i))ch=true;if(ch)this._touch(col);
    return this._guard(()=>this.b.remove(ids.map(i=>({collection:col,id:i}))))}
  _applySeq(rows){for(const r of rows||[]){const cur=this.cols[r.collection]?.get(r.id);if(cur&&r.seq!=null&&cur.seq!==+r.seq){cur.seq=+r.seq;this._touch(r.collection)}}}
  /* écritures groupées (import de relevés ou de sauvegarde) */
  async bulkSet(list){list=list.flatMap(x=>this._rows(x.collection,x.id,clone(x.data)));list.forEach(x=>this._put(x.collection,x.id,x.data));
    // une ligne déjà enregistrée en privé par l'autre (invisible ici) bloque tout le lot : on enregistre le reste une par une et on laisse la sienne
    const rls=e=>/row-level security|42501/i.test(String((e&&(e.message||e.code))||e));
    return this._guard(async()=>{for(let i=0;i<list.length;i+=400){const part=list.slice(i,i+400);
      try{this._applySeq(await this.b.upsert(part))}catch(e){if(!rls(e))throw e;
        for(const x of part){try{this._applySeq(await this.b.upsert([x]))}catch(e2){if(!rls(e2))throw e2;if(this.cols[x.collection]&&this.cols[x.collection].delete(x.id))this._touch(x.collection)}}}}})}
  async bulkDelete(list){list.forEach(x=>{if(this.cols[x.collection].delete(x.id))this._touch(x.collection)});
    return this._guard(async()=>{for(let i=0;i<list.length;i+=200)await this.b.remove(list.slice(i,i+200))})}
  dump(){const o={};for(const c of COLS)o[c]=this._docs(c).map(d=>({id:d.id,...d.data()}));return o}
  /* --- interface identique à window.claude.use("db") --- */
  collection(col){const self=this;
    const q=filter=>({
      limit(){return q(filter)},
      where(f,op,v){return q(d=>(!filter||filter(d))&&(op==="in"?v.includes(d[f]):op==="=="?d[f]===v:true))},
      async get(){const s=self._snap(col);const docs=filter?s.docs.filter(d=>filter(d.data())):s.docs;return{docs,size:docs.length,empty:!docs.length,forEach:f=>docs.forEach(f)}},
      onSnapshot(cb){if(!self.subs.has(col))self.subs.set(col,new Set());const set=self.subs.get(col);set.add(cb);
        if(self.loaded)setTimeout(()=>{if(set.has(cb))cb(self._snap(col))},0);return()=>set.delete(cb)},
      async add(data){const id=rid();await self.set(col,id,data);return{id}},
      doc(id){return self.doc(col+"/"+(id||rid()))}
    });
    return q(null)}
  doc(path){const self=this;const i=path.indexOf("/"),col=path.slice(0,i),id=path.slice(i+1);
    if(!this.cols[col])throw new StoreError("bad_collection",col);
    return{id,
      set:data=>self.set(col,id,data),
      update:patch=>self.update(col,id,patch),
      delete:()=>self.remove(col,id),
      async get(){return self._docSnap(col,id)},
      onSnapshot(cb){if(!self.docSubs.has(path))self.docSubs.set(path,new Set());const set=self.docSubs.get(path);set.add(cb);
        if(self.loaded)setTimeout(()=>{if(set.has(cb))cb(self._docSnap(col,id))},0);return()=>set.delete(cb)}}}
}

/* ---------- serveur Supabase ---------- */
function supabaseBackend(sb,hid,me){
  let chans=[];let onEv=null,onSt=null;
  const sel="collection,id,data,seq";
  const err=r=>{if(r.error)throw r.error;return r.data};
  const api={
    async loadAll(){const out=[];for(let from=0;;from+=1000){const d=err(await sb.from("docs").select(sel).eq("household_id",hid).order("seq").range(from,from+999));out.push(...d);if(d.length<1000)break}return out},
    // une donnée confiée à l'autre est d'abord écrite comme à soi, puis confiée (elle n'est plus lisible ensuite)
    async upsert(rows){const give=rows.filter(r=>r.owner&&r.owner!==me);
      const res=err(await sb.from("docs").upsert(rows.map(r=>({household_id:hid,collection:r.collection,id:r.id,data:r.data,owner:give.includes(r)?me:r.owner||null})),{onConflict:"household_id,collection,id"}).select("collection,id,seq"));
      for(const r of give)err(await sb.rpc("doc_give",{p_household:hid,p_collection:r.collection,p_id:r.id,p_owner:r.owner}));
      return res.filter(x=>!give.some(r=>r.collection===x.collection&&r.id===x.id))},
    async patch(col,id,p,owner){return err(await sb.rpc("doc_update",{p_household:hid,p_collection:col,p_id:id,p_patch:p,p_owner:owner||null}))},
    async remove(list){const by={};list.forEach(x=>(by[x.collection]=by[x.collection]||[]).push(x.id));
      for(const[c,ids]of Object.entries(by))err(await sb.from("docs").delete().eq("household_id",hid).eq("collection",c).in("id",ids))},
    subscribe(ev,st){onEv=ev;onSt=st;api.resubscribe(true)},
    resubscribe(force){if(!onEv)return;if(!force&&chans.length&&chans.every(c=>c.state==="joined"))return;
      chans.forEach(c=>{try{sb.removeChannel(c)}catch(_){}});
      const h=p=>{const n=p.new||{},o=p.old||{};
        if(p.eventType==="DELETE"){if(o.household_id&&o.household_id!==hid)return;if(o.collection&&o.id)onEv({type:"delete",collection:o.collection,id:o.id});return}
        if(n.household_id!==hid)return;onEv({type:"put",collection:n.collection,id:n.id,data:n.data,seq:+n.seq})};
      const a=sb.channel("docs-"+hid).on("postgres_changes",{event:"*",schema:"public",table:"docs",filter:"household_id=eq."+hid},h);
      const b=sb.channel("docs-del-"+hid).on("postgres_changes",{event:"DELETE",schema:"public",table:"docs"},h);
      a.subscribe(s=>onSt&&onSt(s==="SUBSCRIBED"?"live":s==="CHANNEL_ERROR"||s==="TIMED_OUT"?"error":"online"));b.subscribe();
      chans=[a,b]}
  };
  return api;
}

/* ---------- connexion ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function screen(html){let el=$("#auth");if(!el){el=document.createElement("div");el.id="auth";document.body.appendChild(el)}
  el.hidden=false;el.innerHTML=`<div class="auth-in"><div class="label">Quentin &amp; Juliette</div><h1>Budget du foyer</h1>${html}</div>`;return el}
const hideScreen=()=>{const el=$("#auth");if(el)el.hidden=true};
const MSG={mfa_required:"Code de vérification requis : reconnecte-toi.",not_invited:"Cette adresse n'est pas invitée dans le foyer. Demande à l'autre membre de t'inviter depuis Réglages, puis reconnecte-toi.",
  household_full:"Le foyer a déjà ses deux membres.",bad_email:"Adresse e-mail invalide.",not_member:"Tu n'es pas membre du foyer."};
const codeOf=e=>{const m=String(e&&(e.message||e.details||e.hint)||e||"");for(const k of Object.keys(MSG).concat("need_person"))if(m.includes(k))return k;return m};

async function start(){
  // mode test : magasin en mémoire injecté par les tests automatiques
  if(window.BF_TEST_BACKEND){const st=new Store(window.BF_TEST_BACKEND,null,window.BF_TEST_PRIV?window.BF_TEST_ME:null);await st.init();
    return{db:st,me:window.BF_TEST_ME||"quentin",priv:!!window.BF_TEST_PRIV,email:"test@example.com",test:true,members:[],invites:[],bank:window.BF_TEST_BANK,bankTake:window.BF_TEST_BANK_TAKE}}
  const C=window.BF_CONFIG||{};
  if(!C.SUPABASE_URL||/VOTRE|YOUR|xxxx/i.test(C.SUPABASE_URL)||!C.SUPABASE_ANON_KEY||/VOTRE|YOUR/i.test(C.SUPABASE_ANON_KEY)){
    screen(`<p>L'appli n'est pas encore reliée à Supabase.</p><p class="small muted">Ouvre le fichier <b>config.js</b> et colle l'adresse du projet et la clé « anon public » (voir le guide d'installation, étape 3).</p>`);return null}
  if(!window.supabase){screen(`<p>Impossible de charger l'appli. Vérifie la connexion et rouvre-la.</p>`);return null}
  const sb=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"implicit",storageKey:"bf.auth"}});
  // retour de la banque dans Safari (pas là où la liaison a commencé) : on dépose la réponse pour l'appli, sans avoir besoin d'être connecté ici
  {const q=new URLSearchParams(location.search),st=q.get("state");let pend=null;try{pend=JSON.parse(localStorage.getItem("bf.bankPending")||"null")}catch(_){}
    if(st&&(q.has("code")||q.has("error"))&&!(pend&&pend.state===st)){
      const err=q.has("error")?(q.get("error_description")||q.get("error")):null;
      const r=await sb.rpc("bank_put_return",{p_state:st,p_code:q.get("code"),p_error:err});
      if(!r.error){history.replaceState(null,"",location.pathname);
        screen(err?`<h2>Liaison annulée</h2><p>La banque n'a pas donné son accord. Reviens dans l'appli « Budget » de l'écran d'accueil pour recommencer.</p>`
          :`<h2>C'est presque fini ✓</h2><p>La banque a bien répondu. Ferme cette page et reviens dans l'appli « Budget » de l'écran d'accueil : la liaison s'y termine toute seule.</p>`);return null}}}
  let {data:{session}}=await sb.auth.getSession();
  if(location.hash.includes("access_token")||location.hash.includes("error"))history.replaceState(null,"",location.pathname+location.search);
  // hors ligne avec une session connue : on ouvre avec le cache
  const offlineCtx=()=>{const last=JSON.parse(localStorage.getItem("bf.last")||"null");if(!last)return null;
    const st=new Store({loadAll:()=>Promise.reject(new Error("offline")),upsert:()=>Promise.reject(new Error("offline")),patch:()=>Promise.reject(new Error("offline")),remove:()=>Promise.reject(new Error("offline"))},"bf.cache."+last.hid+"."+last.person,last.person);
    return st.init().then(()=>({db:st,me:last.person,priv:true,email:last.email,members:[],invites:[],offline:true,sb}))};
  if(!session){if(navigator.onLine===false){const c=await offlineCtx();if(c)return c}session=await loginFlow(sb)}
  // double vérification : code à 6 chiffres (app Mots de passe de l'iPhone) avant tout accès aux données
  if(navigator.onLine!==false){await mfaGate(sb,session);session=(await sb.auth.getSession()).data.session||session}
  // famille
  let hh;
  for(let person=null;;){
    const r=await sb.rpc("bootstrap",{p_person:person});
    if(!r.error){hh=Array.isArray(r.data)?r.data[0]:r.data;break}
    const code=codeOf(r.error);
    if(code==="need_person"){person=await askPerson();continue}
    if(/fetch|network|Failed/i.test(r.error.message||"")){const c=await offlineCtx();if(c)return c}
    await new Promise(()=>{screen(`<p class="notice">${esc(MSG[code]||("Erreur : "+code))}</p><p class="small muted">Connecté avec ${esc(session.user.email)}.</p><button class="btn" id="aOut">Se déconnecter</button>`);
      $("#aOut").onclick=async()=>{await sb.auth.signOut();location.reload()}});
  }
  localStorage.setItem("bf.last",JSON.stringify({hid:hh.household_id,person:hh.person,email:session.user.email}));
  const st=new Store(supabaseBackend(sb,hh.household_id,hh.person),"bf.cache."+hh.household_id+"."+hh.person,hh.person);
  hideScreen();
  const ctx={db:st,sb,hid:hh.household_id,me:hh.person,priv:true,email:session.user.email,members:[],invites:[]};
  ctx.bankTake=async state=>{const r=await sb.rpc("bank_take_return",{p_state:state});if(r.error)throw r.error;return(r.data||[])[0]||null};
  ctx.loadMembers=async()=>{const m=await sb.from("household_members").select("person,email,created_at").order("created_at");
    const i=await sb.from("household_invites").select("email,person,created_at");ctx.members=m.data||[];ctx.invites=i.data||[];return ctx};
  ctx.invite=async email=>{const r=await sb.rpc("invite_member",{p_email:email});if(r.error)throw new StoreError(codeOf(r.error),MSG[codeOf(r.error)]||r.error.message);await ctx.loadMembers();return r.data};
  ctx.cancelInvite=async email=>{await sb.from("household_invites").delete().eq("household_id",hh.household_id).eq("email",email);await ctx.loadMembers()};
  ctx.bank=async(action,body={})=>{let r;try{r=await sb.functions.invoke("bank",{body:{action,...body}})}catch(e){r={error:e}}
    if(r.error){let m=r.error.message||"",own=false,det="";const st=r.error.context&&r.error.context.status;
      try{const j=await r.error.context.clone().json();if(j&&j.error&&typeof j.error==="string"&&!j.code){m=j.error;own=true}else det=String(j.message||j.msg||j.error||j.code||"")}catch(_){try{det=(await r.error.context.text()).slice(0,120)}catch(__){}}
      if(!own){if(navigator.onLine===false)m="Pas de connexion internet.";
        else if(st===404)m="La fonction « bank » est introuvable : crée-la dans Supabase › Edge Functions, avec le nom bank exactement.";
        else if(st===401)m="Supabase refuse l'appel (401) : désactive « Verify JWT » dans les réglages de la fonction bank."+(det?" ("+det+")":"");
        else m="La fonction « bank » ne répond pas"+(st?" (erreur "+st+(det?" : "+det:"")+")":"")+" : vérifie qu'elle est bien déployée dans Supabase.";}
      throw new StoreError("bank",m)}return r.data};
  ctx.signOut=async()=>{try{localStorage.removeItem("bf.cache."+hh.household_id+"."+hh.person);localStorage.removeItem("bf.last")}catch(_){}await sb.auth.signOut();location.reload()};
  sb.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT")location.reload()});
  ctx.loadMembers().catch(()=>{});
  await st.init();
  return ctx;
}

function loginFlow(sb){return new Promise(done=>{
  let email=localStorage.getItem("bf.email")||"";
  // connexion principale : e-mail + mot de passe (aucun e-mail à recevoir)
  const step1=(msg)=>{screen(`<p class="small muted">Connecte-toi avec ton e-mail et ton mot de passe. La première fois, touche « Créer mon compte ».</p>
    ${msg?`<p class="notice small">${msg}</p>`:""}
    <form id="aF" class="aform"><label>Adresse e-mail<input id="aEmail" type="email" autocomplete="username" inputmode="email" required value="${esc(email)}"></label>
    <label>Mot de passe <span class="small">(8 caractères minimum)</span><input id="aPass" type="password" autocomplete="current-password" minlength="8" required></label>
    <button class="btn primary" type="submit">Se connecter</button>
    <button class="btn" type="button" id="aNew">Créer mon compte</button>
    <button class="btn ghost" type="button" id="aOtp">Recevoir plutôt un code par e-mail</button></form>`);
    const vals=()=>{email=$("#aEmail").value.trim().toLowerCase();localStorage.setItem("bf.email",email);return{email,password:$("#aPass").value}};
    $("#aF").onsubmit=async e=>{e.preventDefault();const r=await sb.auth.signInWithPassword(vals());
      if(r.error||!r.data.session){step1(/confirm/i.test(r.error&&r.error.message||"")?"Ce compte attend une confirmation par e-mail : dans Supabase, désactive « Confirm email » (Authentication › Sign In / Providers › Email), puis réessaie.":"E-mail ou mot de passe incorrect. Première fois ? Touche « Créer mon compte ».");return}
      done(r.data.session)};
    $("#aNew").onclick=async()=>{const f=$("#aF");if(!f.reportValidity())return;const v=vals();
      const r=await sb.auth.signUp({...v,options:{emailRedirectTo:location.origin+location.pathname}});
      if(r.error){step1(/already|registered|exists/i.test(r.error.message)?"Ce compte existe déjà : tape ton mot de passe et touche « Se connecter ».":/password/i.test(r.error.message)?"Mot de passe trop simple : 8 caractères minimum, avec des lettres et des chiffres.":esc(r.error.message));return}
      if(!r.data.session){step1("Compte créé, mais Supabase demande une confirmation par e-mail. Dans Supabase, désactive « Confirm email » (Authentication › Sign In / Providers › Email), puis touche « Se connecter ».");return}
      done(r.data.session)};
    $("#aOtp").onclick=()=>stepOtp()};
  // autre possibilité : code reçu par e-mail (demande un modèle d'e-mail avec {{ .Token }})
  const stepOtp=(msg)=>{screen(`<p class="small muted">Tu reçois un e-mail avec un code de connexion.</p>
    ${msg?`<p class="notice small">${msg}</p>`:""}
    <form id="aO" class="aform"><label>Adresse e-mail<input id="aEmail" type="email" autocomplete="email" inputmode="email" required value="${esc(email)}"></label>
    <button class="btn primary" type="submit">Recevoir le code</button><button class="btn ghost" type="button" id="aBack0">Revenir au mot de passe</button></form>`);
    $("#aBack0").onclick=()=>step1();
    $("#aO").onsubmit=async e=>{e.preventDefault();email=$("#aEmail").value.trim().toLowerCase();localStorage.setItem("bf.email",email);
      const b=e.target.querySelector("button");b.disabled=true;b.textContent="Envoi…";
      const r=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+location.pathname,shouldCreateUser:true}});
      if(r.error){stepOtp(/rate|limit|seconds/i.test(r.error.message)?"Trop de demandes : attends quelques minutes avant de redemander un e-mail.":esc(r.error.message));return}
      step2()}};
  const step2=(msg)=>{screen(`<p>E-mail envoyé à <b>${esc(email)}</b>.</p>
    <p class="small muted">Depuis l'appli installée sur l'écran d'accueil, tape ici le <b>code</b> reçu dans l'e-mail. Dans Safari, tu peux aussi toucher le lien.</p>
    ${msg?`<p class="notice small">${msg}</p>`:""}
    <form id="aC" class="aform"><label>Code reçu<input id="aCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="10" required></label>
    <button class="btn primary" type="submit">Se connecter</button><button class="btn ghost" type="button" id="aBack">Changer d'adresse ou renvoyer</button></form>`);
    $("#aBack").onclick=()=>stepOtp();
    $("#aC").onsubmit=async e=>{e.preventDefault();const token=$("#aCode").value.replace(/\D/g,"");
      const r=await sb.auth.verifyOtp({email,token,type:"email"});
      if(r.error||!r.data.session){step2("Code incorrect ou expiré. Vérifie le dernier e-mail reçu, ou redemande un code.");return}
      done(r.data.session)}};
  sb.auth.onAuthStateChange((ev,s)=>{if(s&&ev==="SIGNED_IN")done(s)});
  step1();
})}

/* ---------- double vérification (TOTP) ---------- */
async function mfaGate(sb,session){
  for(;;){const a=await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if(a.error)return;               // réseau : la base refusera de toute façon sans le code
    if(a.data.currentLevel==="aal2")return;
    const f=await sb.auth.mfa.listFactors();const ok=(f.data&&f.data.totp||[]).filter(x=>x.status==="verified");
    if(ok.length)await mfaChallenge(sb,ok[0],session);else await mfaEnroll(sb,f.data&&f.data.all||[],session)}}
const outBtn=`<button class="btn ghost" type="button" id="aOut">Se déconnecter</button>`;
const bindOut=sb=>{const b=$("#aOut");if(b)b.onclick=async()=>{await sb.auth.signOut();location.reload()}};
function mfaChallenge(sb,factor,session){return new Promise(done=>{
  const show=msg=>{screen(`<p><b>Code de vérification</b></p><p class="small muted">Tape le code à 6 chiffres de l'app <b>Mots de passe</b> (Budget du foyer). Sur iPhone, il est souvent proposé au-dessus du clavier.</p>
    ${msg?`<p class="notice small">${msg}</p>`:""}
    <form id="aM" class="aform"><input type="email" autocomplete="username" value="${esc(session.user.email)}" readonly tabindex="-1" aria-hidden="true" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none">
    <label>Code<input id="aMc" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required></label>
    <button class="btn primary" type="submit">Valider</button>${outBtn}</form><p class="small muted">${esc(session.user.email)}</p>`);
    bindOut(sb);setTimeout(()=>{const i=$("#aMc");if(i)i.focus()},50);
    // code proposé par l'iPhone au-dessus du clavier : dès les 6 chiffres reçus, on valide sans autre appui
    let sending=false;
    $("#aMc").addEventListener("input",e=>{if(e.target.value.replace(/\D/g,"").length===6&&!sending)$("#aM").requestSubmit()});
    $("#aM").onsubmit=async e=>{e.preventDefault();if(sending)return;sending=true;const code=$("#aMc").value.replace(/\D/g,"");const b=e.target.querySelector("button[type=submit]");b.disabled=true;b.textContent="Vérification…";
      const r=await sb.auth.mfa.challengeAndVerify({factorId:factor.id,code});
      if(r.error){show(/rate|many/i.test(r.error.message)?"Trop d'essais : attends une minute.":"Code incorrect ou expiré : prends le code affiché maintenant (il change toutes les 30 secondes).");return}
      done()}};
  show()})}
function mfaEnroll(sb,all,session){return new Promise(async done=>{
  for(const f of all.filter(x=>x.status!=="verified"))try{await sb.auth.mfa.unenroll({factorId:f.id})}catch(_){}
  const r=await sb.auth.mfa.enroll({factorType:"totp",friendlyName:"Budget "+new Date().toISOString().slice(0,16),issuer:"Budget du foyer"});
  if(r.error){screen(`<p class="notice">Impossible d'activer le code de vérification : ${esc(r.error.message)}</p><p class="small muted">Dans Supabase, vérifie que l'option TOTP est activée (Authentication › Multi-Factor).</p><div class="aform"><button class="btn primary" id="aRetry">Réessayer</button>${outBtn}</div>`);
    bindOut(sb);$("#aRetry").onclick=()=>done();return}
  const {id,totp}=r.data;const secret=totp.secret.replace(/(.{4})/g,"$1 ").trim();
  const show=msg=>{screen(`<p><b>Sécurise ton compte</b></p>
    <p class="small muted">En plus du mot de passe, un code à 6 chiffres sera demandé à la connexion. Il est créé par l'app <b>Mots de passe</b> de l'iPhone (une seule mise en place).</p>
    <div class="aform">
      <a class="btn primary" href="${esc(totp.uri)}">1. Ajouter à l'app Mots de passe</a>
      <details class="small"><summary>Si le bouton ne marche pas</summary><p class="muted">Ouvre l'app Mots de passe › touche <b>+</b> (ou un mot de passe existant) › <b>Configurer le code de validation</b> › <b>Saisir la clé de configuration</b>, puis colle cette clé :</p>
        <p><code id="aKey" style="user-select:all;-webkit-user-select:all;font-size:15px;word-break:break-all">${esc(secret)}</code></p><button class="btn small" type="button" id="aCopy">Copier la clé</button>
        <p class="muted">Ou scanne ce QR code depuis un autre appareil :</p><img alt="QR code" src="${esc(totp.qr_code)}" style="width:180px;height:180px;background:#fff;border-radius:8px;padding:6px"></details>
    </div>
    ${msg?`<p class="notice small">${msg}</p>`:""}
    <form id="aE" class="aform"><label>2. Tape le code affiché<input id="aEc" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required></label>
    <button class="btn primary" type="submit">Activer</button>${outBtn}</form><p class="small muted">${esc(session.user.email)}</p>`);
    bindOut(sb);
    $("#aCopy").onclick=async()=>{try{await navigator.clipboard.writeText(totp.secret);$("#aCopy").textContent="Clé copiée"}catch(_){}};
    $("#aE").onsubmit=async e=>{e.preventDefault();const code=$("#aEc").value.replace(/\D/g,"");const b=e.target.querySelector("button[type=submit]");b.disabled=true;b.textContent="Vérification…";
      const v=await sb.auth.mfa.challengeAndVerify({factorId:id,code});
      if(v.error){show("Code incorrect : prends le code affiché maintenant pour « Budget du foyer » (il change toutes les 30 secondes).");return}
      done()}};
  show()})}

function askPerson(){return new Promise(done=>{
  screen(`<p>Bienvenue ! Tu es le premier membre du foyer. Qui es-tu ?</p>
    <div class="aform"><button class="btn primary" data-p="quentin">Quentin</button><button class="btn primary jbtn" data-p="juliette">Juliette</button></div>
    <p class="small muted">L'autre personne sera invitée ensuite depuis Réglages.</p>`);
  document.querySelectorAll("#auth [data-p]").forEach(b=>b.onclick=()=>done(b.dataset.p));
})}

window.BF={start,Store,StoreError,deepMerge,supabaseBackend,splitMonth,mergeMonths,ownerOf};
})();
