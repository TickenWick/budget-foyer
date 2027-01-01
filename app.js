const CATS=["Logement","Internet & téléphone","Abonnements","Assurances","Animaux","Transport","Courses","Restaurants","Shopping","Santé","Loisirs","Crédits & dettes","Épargne & projets","Frais professionnels","Impôts & cotisations","Retraits","Autres"];
const PAYERS={commun:"Commun",quentin:"Quentin",juliette:"Juliette"};
// vie privée : chacun ne voit que le commun et ses propres comptes, charges, revenus et dépenses
const PRIV=()=>!!(S.auth&&S.auth.priv&&S.me);
const MYW=()=>S.me==="juliette"?"j":"q";
const seeW=W=>!PRIV()||W===MYW();
window.BF_accOwner=id=>{const a=(typeof S!=="undefined"&&S.accounts||[]).find(x=>x.id===id);return a?ownerOf(a):null};
const OTHER=()=>S.me==="juliette"?"quentin":"juliette";
// thème rose : petite pluie de cœurs et de paillettes quand on touche un bouton principal
function heartBurst(x,y){if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;const G=["♥","✦","♡","✧","♥","✨"];
  for(let i=0;i<10;i++){const el=document.createElement("span");el.className="bf-pop";el.textContent=G[i%G.length];el.setAttribute("aria-hidden","true");
    const a=-Math.PI/2+(Math.random()-.5)*2.4,d=50+Math.random()*60;
    el.style.left=x+"px";el.style.top=y+"px";el.style.fontSize=(12+Math.random()*12)+"px";
    el.style.setProperty("--dx",Math.cos(a)*d+"px");el.style.setProperty("--dy",Math.sin(a)*d+"px");el.style.setProperty("--rot",(Math.random()*80-40)+"deg");
    document.body.appendChild(el);setTimeout(()=>el.remove(),1000)}}
document.addEventListener("pointerdown",e=>{if(!document.documentElement.hasAttribute("data-girly"))return;
  const b=e.target.closest&&e.target.closest(".btn.primary,#girlyT,[data-incset]");if(b)heartBurst(e.clientX,e.clientY)},{passive:true});
// thème rose : d'office sur le compte de Juliette, réglable sur chaque téléphone (Réglages)
const isGirly=()=>{let v=null;try{v=localStorage.getItem("bf.girly")}catch(_){}return v==null?S.me==="juliette":v==="1"};
function applyGirly(){const on=isGirly(),R=document.documentElement;if(on)R.dataset.girly="";else delete R.dataset.girly;
  const h=document.getElementById("hello");if(h)h.textContent=on?`Coucou ${PAYERS[S.me]||""} ✨`:"Quentin & Juliette";
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{const d=/dark/.test(m.media);m.content=on?(d?"#1D0C17":"#FFF0F6"):(d?"#0F1422":"#F3F5F8")})}
const SH=["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const MN=["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const S={db:null,recurring:[],accounts:[],months:{},settings:{rev:{q:0,j:0},splitQ:.5,budgets:{}},expenses:[],goals:[],view:"apercu",month:null,loaded:false,import:null,payFilter:"tous",expUnsub:null};
const now=new Date(); const CUR=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
S.month=CUR;
try{const v=sessionStorage.getItem("bf.view"); if(v) S.view=v; localStorage.removeItem("bf.view"); S.reviewImport=!!localStorage.getItem("bf.review");}catch(e){}

const eur=(n,d=2)=>(n<-0.004?"−":"")+Math.abs(n||0).toLocaleString("fr-FR",{minimumFractionDigits:d,maximumFractionDigits:d})+" €";
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const mLabel=k=>{const[y,m]=k.split("-");return `${MN[+m-1]} ${y}`};
const shiftM=(k,d)=>{let[y,m]=k.split("-").map(Number);m+=d;while(m<1){m+=12;y--}while(m>12){m-=12;y++}return `${y}-${String(m).padStart(2,"0")}`};
const inMonth=(r,k)=>(!r.from||k>=r.from)&&(!r.until||k<=r.until);
const lastBefore=(k,get)=>{const ks2=Object.keys(S.months).filter(x=>x<=k).sort().reverse();for(const x of ks2){const v=get(S.months[x]);if(v!=null&&v!=="")return +v}return null};
// revenus : chaque mois a les siens ; un mois sans revenu saisi compte 0 € (aucune reprise du mois précédent)
const revSet=(k,W)=>{const v=S.months[k]?.rev?.[W];return v!=null&&v!==""};
const revFor=(k,W)=>revSet(k,W)?+S.months[k].rev[W]:0;
const revOnly=k=>Object.fromEntries(["q","j"].filter(W=>revSet(k,W)).map(W=>[W,+S.months[k].rev[W]]));
const contribFor=(k,W)=>lastBefore(k,m=>W==="j"?m.contribJ:m.contribQ);
// part réelle des charges communes : toujours le partage en % (les montants prévus ne servent qu'à titre indicatif)
const shareFor=(k,W,tot)=>{const sq=S.settings.splitQ??.5;return tot*(W==="q"?sq:1-sq)};
const communTot=k=>S.recurring.filter(r=>r.active&&r.payer==="commun").reduce((s,r)=>s+amtFor(r,k),0);
// la durée (début / fin) prime : hors de la période, la charge vaut 0 même si un montant du mois avait été saisi
// fréquence : every = nombre de mois entre deux paiements (1 = tous les mois), anchor = un mois où le paiement tombe
const FREQS=[[1,"Tous les mois"],[2,"Tous les 2 mois"],[3,"Tous les 3 mois"],[4,"Tous les 4 mois"],[6,"Tous les 6 mois"],[12,"Tous les ans"],[24,"Tous les 2 ans"],[36,"Tous les 3 ans"]];
const everyOf=r=>+r.every||(r.yearMonth?12:1);
const anchorOf=r=>r.anchor||(r.yearMonth?`2026-${String(r.yearMonth).padStart(2,"0")}`:(r.from||CUR));
const freqDue=(r,k)=>{const e=everyOf(r);if(e<=1)return true;const d=monthsBetween(anchorOf(r),k);return ((d%e)+e)%e===0};
const nextDue=r=>{let k=baseM();for(let i=0;i<48;i++){if(freqDue(r,k)&&inMonth(r,k))return k;k=shiftM(k,1)}return null};
const amtFor=(r,k)=>!inMonth(r,k)||!freqDue(r,k)?0:r.amounts&&r.amounts[k]!=null?+r.amounts[k]:+r.amount||0;
const norm=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function toast(t){const el=document.getElementById("toast");el.textContent=t;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,2600)}
async function write(fn,ok){if(!S.db){toast("Enregistrement impossible : connecte-toi d'abord.");return false}
  try{await fn();if(ok)toast(ok);return true}catch(e){S.lastErr=String((e&&(e.message||e.code))||e||"").slice(0,160);toast(e&&e.code==="quota_exceeded"?"Espace plein : supprime d'anciennes dépenses.":e&&e.code==="offline"?"Hors ligne : modification non enregistrée.":"Échec de l'enregistrement, réessaie."+(S.lastErr?" ("+S.lastErr.slice(0,90)+")":""));return false}}

/* ---------- calculs ---------- */
function monthData(k){
  const snap=S.months[k];
  const isPast=k<CUR;
  let items;
  if(snap&&snap.items&&isPast){items=snap.items.map(i=>({name:i.name,cat:i.cat,c:i.c||0,j:i.j||0,q:i.q||0}));
    if(S.expenses.some(e=>e.month===k&&e.cat==="Courses"))items=items.filter(i=>i.cat!=="Courses")}
  else{items=[];for(const r of S.recurring){const v=amtFor(r,k);if(!r.active||!v)continue;const it={name:r.name,cat:r.cat,c:0,j:0,q:0,id:r.id};it[r.payer==="commun"?"c":r.payer==="juliette"?"j":"q"]=v;items.push(it)}}
  const rev={q:revFor(k,"q"),j:revFor(k,"j")};
  const sq=S.settings.splitQ??.5;
  const fix={c:0,j:0,q:0};items.forEach(i=>{fix.c+=i.c;fix.j+=i.j;fix.q+=i.q});
  const bc=(snap&&snap.items&&isPast)?new Set():budgetCats(k);
  // mois de paie : à partir du 20, les achats comptent déjà pour le mois suivant (celui que la paie finance)
  const inK=k===baseM()&&k!==CUR?e=>e.month===k||(e.month===CUR&&String(e.date)>=CUR+"-20"):e=>e.month===k;
  // carte à débit différé : ses achats comptent le mois où ils sont prélevés (achats de décembre → janvier),
  // y compris ceux encore en attente ; le mois où le différé s'arrête, on paie donc les deux mois
  const dfr=S.accounts.filter(a=>a.deferredCard),isDef=(a,m)=>!a.deferredUntil||m<a.deferredUntil;
  const cardE=k>=shiftM(CUR,-1)?dfr.flatMap(a=>{let l=[];try{l=cardOps(a)}catch(_){}return l.filter(e=>isDef(a,String(e.date).slice(0,7))?shiftM(String(e.date).slice(0,7),1)===k:inK(e))}):[];
  const onDef=e=>{const a=dfr.find(x=>x.id===e.account);return a&&k>=shiftM(CUR,-1)};
  const exp=S.expenses.filter(e=>!onDef(e)&&inK(e)).concat(cardE).filter(e=>!e.internal&&!bc.has(e.cat));
  const v={c:0,j:0,q:0};exp.forEach(e=>{v[e.payer==="commun"?"c":e.payer==="juliette"?"j":"q"]+=+e.amount||0});
  const live=!(snap&&snap.items&&isPast);
  const shQ=live?shareFor(k,"q",fix.c):fix.c*sq, shJ=live?shareFor(k,"j",fix.c):fix.c*(1-sq);
  const partQ=fix.q+shQ+v.q+v.c*sq, partJ=fix.j+shJ+v.j+v.c*(1-sq);
  const cardSh={q:0,j:0,m:shiftM(k,-1)};cardE.filter(e=>!e.internal&&!bc.has(e.cat)&&isDef(dfr.find(a=>a.id===e.account)||{},String(e.date).slice(0,7))).forEach(e=>{const x=+e.amount||0;if(e.payer==="commun"){cardSh.q+=x*sq;cardSh.j+=x*(1-sq)}else cardSh[e.payer==="juliette"?"j":"q"]+=x});
  return{k,items,rev:{q:+rev.q||0,j:+rev.j||0},fix,v,exp,cardSh,shQ,shJ,partQ,partJ,resteQ:(+rev.q||0)-partQ,resteJ:(+rev.j||0)-partJ,
    source:snap&&snap.items&&isPast?"snapshot":"live"};
}
function byCat(md){const m={};md.items.forEach(i=>{const t=i.c+i.j+i.q;if(t)m[i.cat]=(m[i.cat]||0)+t});
  md.exp.forEach(e=>{m[e.cat||"Autres"]=(m[e.cat||"Autres"]||0)+(+e.amount||0)});
  return Object.entries(m).sort((a,b)=>b[1]-a[1])}
/* ---------- détails dépliables ---------- */
const dk=k=>`data-dk="${esc(k)}"${S.openDet&&S.openDet.has(k)?" open":""}`;
const dmy=d=>d?`${String(d).slice(8,10)}/${String(d).slice(5,7)}`:"";
function opRows(l,mul){if(!l.length)return `<div class="small muted" style="margin-top:6px">Rien à détailler.</div>`;
  return `<div class="rows small" style="margin:6px 0 2px">${l.map(o=>`<div class="row"><span>${o.d?`<span class="num muted">${o.d}</span> `:""}${esc(o.label)} <span class="muted"${o.who==="juliette"?' style="color:var(--j)"':""}>· ${o.tag?o.tag+" · ":""}${PAYERS[o.who]||""}</span></span><span class="amt"${o.who==="juliette"?' style="color:var(--j)"':""}>${eur(o.amt)}${mul?`<span class="muted"> ${mul}</span>`:""}</span></div>`).join("")}</div>`}
const itemOps=(md,f)=>md.items.filter(f).map(i=>({label:i.name,amt:i.c+i.j+i.q,who:i.c?"commun":i.j?"juliette":"quentin",tag:"charge fixe"})).filter(o=>o.amt).sort((a,b)=>b.amt-a.amt);
const expOps=(l,sh)=>l.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(e=>({d:dmy(e.date),label:e.label,amt:(+e.amount||0)*(sh?sh(e):1),who:e.payer,tag:sh&&e.payer==="commun"&&sh(e)<1?"ta part":""}));
function catDetail(md,c){return opRows([...itemOps(md,i=>i.cat===c),...expOps(md.exp.filter(e=>(e.cat||"Autres")===c))])}
const detAlert=(key,t,head,body)=>`<details class="alert pdet" style="--ac:var(--${t});display:block" ${dk(key)}><summary><span>${head} <span class="seed">voir le détail</span></span></summary>${body}</details>`;
/* ---------- suivi des prélèvements (vus sur les relevés ou la banque en direct) ---------- */
// compte d'une charge pour le mois k : on peut changer de compte à partir d'un mois (Courses sur le joint dès février)
const accOf=(r,k)=>{let a=r.account;for(const[m,v]of Object.entries(r.accFrom||{}).sort())if(m<=k&&v)a=v;return a};
const paidIn=k=>Object.fromEntries(Object.entries((S.months[k]&&S.months[k].paid)||{}).filter(([,v])=>v));
const payMonth=d=>+String(d).slice(8,10)>=20?shiftM(String(d).slice(0,7),1):String(d).slice(0,7);
// date jusqu'à laquelle les opérations du compte sont connues (dernière synchro ou dernier relevé)
function knownUntil(accId){const a=S.accounts.find(x=>x.id===accId);const l=(S.bank.links||[]).filter(x=>x.account_id===accId&&x.last_sync).map(x=>x.last_sync).sort().pop();
  const d=[a&&a.updatedAt&&String(a.updatedAt).slice(0,10),l&&String(l).slice(0,10)].filter(Boolean).sort().pop();return d||null}
// état d'une charge fixe pour le mois civil en cours : ok (vue), diff (montant différent), late (pas vue alors que le compte est à jour), wait (à venir)
function chargeStatus(r,k=CUR){const due=amtFor(r,k);if(!r.active||!due||r.budget)return null;const p=paidIn(k)[r.id];
  if(p)return{st:!r.variable&&Math.abs(p.a-due)>0.5&&!(r.diffOk&&r.diffOk[k])?"diff":"ok",d:p.d,a:p.a,due,acc:p.acc||null};
  if(!r.day||!r.account)return{st:"wait",due};
  // payé avec une carte à débit différé (ou montant variable) : pas de prélèvement à attendre ce jour-là
  if(r.variable||(S.accounts.find(a=>a.id===r.account)||{}).deferredCard)return{st:"wait",due};
  const exp=`${k}-${String(Math.min(28,+r.day)).padStart(2,"0")}`,ku=knownUntil(r.account);
  const grace=new Date(exp);grace.setDate(grace.getDate()+3);
  if(k===CUR&&ku&&ku>=grace.toISOString().slice(0,10))return{st:"late",due,exp};
  return{st:"wait",due,exp}}
// opérations importées qui ressemblent à une charge pas encore vue (libellé inconnu, autre compte…)
function lateCands(r,k=CUR){const due=amtFor(r,k),d0=new Date(`${k}-${String(Math.min(28,+r.day)).padStart(2,"0")}T12:00:00`),tol=r.variable?Math.max(5,due*.4):Math.max(2,due*.15);
  return S.expenses.filter(e=>!e.amex&&e.date&&Math.abs(new Date(e.date+"T12:00:00")-d0)<=8*864e5&&Math.abs((+e.amount||0)-due)<=tol&&(!r.account||!e.account||e.account===r.account||sameSide(e.account,r.account)))
    .sort((a,b)=>Math.abs(a.amount-due)-Math.abs(b.amount-due)).slice(0,2)}
// montants vus pour une charge, du plus récent au plus ancien (4 derniers mois)
const seenHist=r=>[0,1,2,3].map(i=>shiftM(CUR,-i)).map(k=>({k,p:paidIn(k)[r.id]})).filter(x=>x.p).map(x=>({k:x.k,a:x.p.a,d:x.p.d}));
function chargePill(r){if(S.month!==CUR&&S.month!==baseM())return "";const c=chargeStatus(r);if(!c)return "";
  const moved=c.acc&&r.account&&c.acc!==r.account?S.accounts.find(a=>a.id===c.acc):null;
  if(moved)return ` <span class="pill warn" style="font-size:11px">passé le ${dmy(c.d)} sur ${esc(moved.name)}</span> <button class="btn small" data-recacc="${esc(r.id)}|${esc(moved.id)}">C'est son compte maintenant</button>`;
  if(c.st==="ok")return ` <span class="pill good" style="font-size:11px">✓ passé le ${dmy(c.d)}</span>`;
  if(c.st==="diff"){const h=seenHist(r);return ` <span class="pill warn" style="font-size:11px">prélevé ${eur(c.a)} le ${dmy(c.d)}, prévu ${eur(c.due)}</span>${h.length>1?`<div class="small muted" style="margin-top:4px">Mois d'avant : ${h.slice(1).map(x=>`${eur(x.a)} en ${MN[+x.k.slice(5)-1].toLowerCase()}`).join(", ")}</div>`:""} <button class="btn small" data-recamt="${esc(r.id)}|${c.a}">Mettre la charge à ${eur(c.a)}</button>`}
  if(c.st==="late"){const cs=lateCands(r);return ` <span class="pill bad" style="font-size:11px">pas encore vu (prévu le ${+r.day})</span> <button class="btn small" data-paidok="${esc(r.id)}">C'est passé</button> <button class="btn small" data-noskip="${esc(r.id)}">Pas prélevé ce mois-ci</button>${cs.map(e=>`<div class="small muted" style="margin-top:4px">Peut-être « ${esc(e.label)} », ${eur(e.amount)} le ${dmy(e.date)}${e.account!==r.account?` sur ${esc((S.accounts.find(a=>a.id===e.account)||{}).name||"un autre compte")}`:""} <button class="btn small" data-seenpick="${esc(r.id)}|${esc(e.id)}">C'est lui</button></div>`).join("")}`}
  return ""}
/* ---------- plan de virements ---------- */
// le plan d'un mois sert à plusieurs cartes du même écran : calculé une fois, oublié juste après l'affichage
const planCache=new Map();let planTick=0;
function plan(k,opt={}){const key=k+"|"+(opt.full?1:0)+"|"+(opt.full===false?0:1);if(planCache.has(key))return planCache.get(key);
  const v=planRaw(k,opt);planCache.set(key,v);if(!planTick){planTick=1;setTimeout(()=>{planCache.clear();planTick=0},0)}return v}
function planRaw(k,opt={}){
  const sq=S.settings.splitQ??.5, margin=opt.full?0:+(S.settings.margin??50);
  const isCur=!opt.full&&k===CUR, today=isCur?now.getDate():0;
  const ghosts=PRIV()?[...new Set(S.recurring.filter(r=>r.active&&r.account&&r.payer==="commun"&&!S.accounts.some(a=>a.id===r.account)).map(r=>r.account))].map(id=>({id,name:"Compte de "+PAYERS[OTHER()],owner:OTHER(),ghost:true,order:1e9})):[];
  const accs=S.accounts.concat(ghosts).sort((a,b)=>(a.order||0)-(b.order||0)).map(a=>{
    let ch=S.recurring.filter(r=>r.active&&accOf(r,k)===a.id&&amtFor(r,k)>0).map(r=>{
      const amt=amtFor(r,k), q=r.payer==="commun"?amt*sq:r.payer==="quentin"?amt:0, j=amt-q;
      const cs=isCur?chargeStatus(r,k):null;return{id:r.id,name:r.name,amt,q,j,day:r.day?+r.day:null,payer:r.payer,done:isCur&&(cs&&(cs.st==="ok"||cs.st==="diff")?true:cs&&cs.st==="late"?false:!!(r.day&&+r.day<today))}});
    if(a.deferredCard){const pk=shiftM(k,-1);const bc=a.deferredUntil&&pk>=a.deferredUntil?new Set():new Set(S.recurring.filter(r=>r.active&&r.budget&&amtFor(r,pk)>0&&accOf(r,pk)===a.id).map(r=>r.cat));const ce=S.expenses.filter(e=>e.account===a.id&&e.month===pk&&!e.internal&&!bc.has(e.cat));
      if(ce.length){let amt=ce.reduce((s,e)=>s+(+e.amount||0),0),q=ce.reduce((s,e)=>s+(e.payer==="commun"?(+e.amount||0)*sq:e.payer==="quentin"?(+e.amount||0):0),0);
        // mois d'achats pas fini : on prévoit ce qu'il coûtera à la fin, pas seulement ce qui est déjà passé
        if(pk===CUR){const d=cardDebit(a,k),est=d.v-d.c;if(est>amt){q=q*est/amt;amt=est}}
        ch.push({id:"carte",name:`Carte différée (achats de ${mLabel(pk).toLowerCase()}${pk===CUR?", estimés":""})`,amt,q,j:amt-q,day:1,payer:"quentin",done:isCur&&1<today})}}
    ch.sort((x,y)=>(x.day||32)-(y.day||32));
    const need=ch.reduce((s,c)=>s+c.amt,0), up=ch.filter(c=>!c.done), rest=up.reduce((s,c)=>s+c.amt,0);
    const qUp=up.reduce((s,c)=>s+c.q,0), jUp=up.reduce((s,c)=>s+c.j,0);
    const fresh=a.updatedAt&&String(a.updatedAt).slice(0,7)===CUR;
    const useBal=isCur&&a.balance!=null&&fresh;
    const toSend=useBal?Math.max(0,rest+margin-a.balance):need+margin*(need>0);
    const base=useBal?rest:need, rq=base?(useBal?qUp:ch.reduce((s,c)=>s+c.q,0))/base:0;
    let run=useBal?+a.balance+toSend:toSend, low=run;const tl=up.map(c=>{run-=c.amt;low=Math.min(low,run);return{...c,after:run}});
    return{a,ch,need,rest,useBal,toSend,sendQ:toSend*rq,sendJ:toSend*(1-rq),tl,low,undated:ch.filter(c=>!c.day).length}});
  return{accs:accs.filter(x=>x.ch.length||x.a.balance!=null),margin,isCur,unassigned:S.recurring.filter(r=>r.active&&+r.amount>0&&!r.account&&r.payer==="commun")};
}
// enveloppe (Courses) payée avec la carte différée : proposer de la passer sur le compte joint à partir d'un mois
function envMoveBox(tk){const jt=S.accounts.find(a=>a.kind==="joint"&&!a.deferredCard);if(!jt)return "";const from=tk>CUR?tk:shiftM(CUR,1);
  return S.recurring.filter(r=>r.active&&r.budget&&r.payer==="commun"&&amtFor(r,tk)>0).map(r=>{const cur=S.accounts.find(a=>a.id===accOf(r,tk)),fm=Object.entries(r.accFrom||{}).find(([m])=>m>CUR);
    if(fm&&fm[1]===jt.id)return `<div class="small" style="margin-top:10px">✓ ${esc(r.cat||r.name)} sur <b>${esc(jt.name)}</b> à partir de ${mLabel(fm[0]).toLowerCase()}. <button class="btn small ghost" data-envundo="${esc(r.id)}">Annuler</button></div>`;
    if(!cur||!cur.deferredCard)return "";
    return `<div class="alert" style="--ac:var(--accent);margin-top:10px"><span>Les <b>${esc((r.cat||r.name).toLowerCase())}</b> (${eur(amtFor(r,tk),0)}) sont payées avec ${esc(cur.name)}. <button class="btn small" data-envmove="${esc(r.id)}|${esc(jt.id)}|${from}">Les faire avec ${esc(jt.name)} à partir de ${mLabel(from).toLowerCase()}</button><div class="small muted" style="margin-top:4px">Les courses déjà payées avec la carte restent prévues pour son prélèvement du mois suivant.</div></span></div>`}).join("")}
// charges supprimées dont les prélèvements restent dans l'historique : on peut les remettre telles quelles
function orphanCharges(){const seen={},all={};for(const k of Object.keys(S.months).filter(k=>/^\d{4}-\d{2}$/.test(k)).sort())for(const[id,p]of Object.entries(paidIn(k)))if(p&&!S.recurring.some(r=>r.id===id)){seen[id]={id,a:p.a,acc:p.acc,d:p.d,o:p.o,k};(all[id]=all[id]||[]).push(+p.a)}
  for(const id in seen){const c={};all[id].forEach(a=>c[a]=(c[a]||0)+1);seen[id].usual=+Object.entries(c).sort((x,y)=>y[1]-x[1]||+y[0]-+x[0])[0][0]}
  let no=[];try{no=JSON.parse(localStorage.getItem("bf.orphNo")||"[]")}catch(_){}
  return Object.values(seen).filter(x=>x.k>=shiftM(CUR,-2)&&!no.includes(x.id)).map(x=>{const nm=x.id.replace(/-(commun|quentin|juliette)$/,"").replace(/[-_]+/g," ").replace(/\d+$/,"").trim();
    const name=nm.length>=3&&!/^[a-z0-9]{12,}$/i.test(nm.replace(/ /g,""))?nm[0].toUpperCase()+nm.slice(1):"Charge supprimée";
    const payer=x.o||(/-(quentin|juliette)$/.exec(x.id)||[])[1]||"commun";
    return{...x,name,payer,cat:/loyer/i.test(name)?"Logement":"Autres",day:+x.d.slice(8,10)}})}
function orphBox(){const orph=orphanCharges();if(!orph.length)return "";
  return `<div class="card"><h2>Charge supprimée par erreur ?</h2><p class="small muted" style="margin:6px 0 8px">Prélevée récemment mais absente des Charges fixes. Vérifie le montant habituel, puis remets-la.</p>${orph.map(o=>`<div class="row small" style="flex-wrap:wrap;gap:6px"><span><b>${esc(o.name)}</b> · le ${o.day} · ${esc(accName0(o.acc))}<div class="muted">dernier prélèvement ${eur(o.a)}</div></span><span style="display:flex;gap:6px;align-items:center"><input id="ra-${esc(o.id)}" type="number" step="0.01" inputmode="decimal" value="${o.usual}" aria-label="Montant habituel" style="width:96px;margin:0"> €<button class="btn small" data-restore="${esc(o.id)}">Remettre</button><button class="btn small ghost" data-orphno="${esc(o.id)}" aria-label="Ne plus proposer">Non</button></span></div>`).join("")}</div>`}
function alertHtml(md,t,h,c){return c?detAlert("bud:"+c,t,h,opRows(expOps(md.exp.filter(e=>!e.internal&&e.cat===c)))):`<div class="alert" style="--ac:var(--${t})"><span>${h}</span></div>`}
// tout ce qui demande une réponse, au même endroit : alertes, achats à classer, règles apprises
function vVerif(){const md=monthData(CUR),al=alerts(md),rk=t=>t==="bad"?0:t==="warn"?1:2;
  const vis=e=>{const a=S.accounts.find(x=>x.id===e.account);return !PRIV()||!a||ownerOf(a)===S.me||ownerOf(a)==="commun"};
  const todo=S.expenses.filter(e=>!e.internal&&e.cat==="Autres"&&e.date>=shiftM(CUR,-1)&&vis(e)).sort((x,y)=>y.date<x.date?-1:1).slice(0,40);
  const rules=Object.entries(payRules()).filter(([,v])=>v);
  return `${orphBox()}
  <div class="card"><div class="head"><h2>À vérifier</h2><span class="pill ${al.some(a=>a[0]==="bad")?"bad":al.length?"warn":"good"}">${al.length||"rien"}</span></div>
    <div class="alerts" style="margin-top:12px">${S.month===CUR?amexAlert():""}${al.slice().sort((x,y)=>rk(x[0])-rk(y[0])).map(([t,h,c])=>alertHtml(md,t,h,c)).join("")||`<div class="empty">Rien à signaler pour ${mLabel(CUR).toLowerCase()}.</div>`}</div></div>
  ${todo.length?`<div class="card"><h2>Achats à classer</h2><p class="small muted" style="margin:6px 0 10px">Rangés dans « Autres ». Choisis la catégorie et à qui c'est : les achats chez le même commerçant suivront.</p>
    <div class="rows small">${todo.map(e=>`<div style="display:grid;grid-template-columns:1fr auto;gap:4px 8px;padding:8px 0;border-top:1px solid var(--line,rgba(127,127,127,.15))"><span>${e.date.slice(8,10)}/${e.date.slice(5,7)} <b>${esc((merchant(e.label)||e.label).replace(/^carte\s+/i,""))}</b> <span class="muted">· ${esc(accName0(e.account))}</span></span><span class="amt">${eur(+e.amount)}</span>
      <span style="display:flex;gap:6px;grid-column:1/-1"><select class="accsel" style="width:auto;margin:0" data-ecat="${e.id}" aria-label="Catégorie">${CATS.map(c=>`<option ${c===e.cat?"selected":""}>${c}</option>`).join("")}</select>${payerSel(e)}</span></div>`).join("")}</div></div>`:""}
  ${rules.length?`<div class="card"><h2>Ce que l'appli a appris</h2><div class="rows small" style="margin-top:8px">${rules.map(([k,v])=>`<div class="row"><span>${esc(k.replace(/^carte\s+/,""))} → <b>${v==="commun"?"Commun":PAYERS[v]}</b></span><button class="btn small ghost" data-prdel="${esc(k)}">Oublier</button></div>`).join("")}</div></div>`:""}`}
const accName0=id=>(S.accounts.find(a=>a.id===id)||{}).name||"";
function vPlan(){
  if(S.month<CUR)return `<div class="empty">Le plan de virements concerne le mois en cours et les suivants. Reviens à ${mLabel(CUR).toLowerCase()} avec la flèche ›.</div>`;
  const ahead=S.month===CUR&&now.getDate()>=20, tk=ahead?shiftM(CUR,1):S.month;
  const p=plan(tk), md=monthData(tk);
  const person=(W,who,name)=>{
    const sal=p.accs.find(x=>x.a.salary&&ownerOf(x.a)===who);
    const send=x=>W==="q"?x.sendQ:x.sendJ;
    const tr=p.accs.filter(x=>x!==sal&&send(x)>0.005);
    const salNeed=sal?sal.ch.reduce((s,c)=>s+c[W],0):0;
    const loose=S.recurring.filter(r=>r.active&&r.payer===who&&!p.accs.some(x=>x.a.id===r.account)).reduce((s,r)=>s+amtFor(r,tk),0);
    const sav=goalsFor(tk,W), savL=(S.goals||[]).filter(g=>goalLeft(g)>0&&goalShare(g,W)>0&&(!g.deadline||tk<=g.deadline)&&goalMonthly(g)>0);
    const tot=tr.reduce((s,x)=>s+Math.ceil(send(x)),0), rev=md.rev[W], left=rev-tot-salNeed-loose-sav;
    const lbl=x=>ownerOf(x.a)!==who&&ownerOf(x.a)!=="commun"?`${esc(x.a.name)} <span class="muted">(sa part des achats communs payés sur ce compte)</span>`:esc(x.a.name);
    const contrib=contribFor(tk,W);
    return `<div class="card person" style="--pc:var(--${W})"><div class="head"><h2>${name}</h2><span class="small muted">${revSet(tk,W)?`revenu prévu ${eur(rev,0)}`:`<b style="color:var(--warn)">revenu de ${mLabel(tk).toLowerCase()} non saisi</b>`}</span></div>
      <div class="rows">
        <div class="label">Virements à faire ${sal?`depuis ${esc(sal.a.name)}`:"depuis le compte où arrive le salaire"}</div>
        ${tr.map(x=>{const up=x.useBal?x.ch.filter(c=>!c.done):x.ch;const sq2=S.settings.splitQ??.5;
          // la carte différée mélange achats communs (partagés) et achats perso : on sépare les deux
          const split=c=>{if(c.id!=="carte")return c.payer===who?{o:c[W],m:0}:{o:0,m:c[W]};const comTot=sq2<1?c.j/(1-sq2):0,m=W==="q"?comTot*sq2:c.j;return{o:c[W]-m,m}};
          const nc=up.filter(c=>c.id!=="carte"),cc=up.find(c=>c.id==="carte"),card=cc?cc[W]:0;
          const own=nc.reduce((s,c)=>s+split(c).o,0),com=nc.reduce((s,c)=>s+split(c).m,0),rest=send(x)-com-own-card;
          const parts=[card>0.005?`achats carte de ${MN[+shiftM(tk,-1).slice(5)-1].toLowerCase()} ${eur(card)}`:"",com>0.005?`part du commun ${eur(com)}`:"",own>0.005?`charges perso ${eur(own)}`:"",rest>0.5?`marge ${eur(rest)}`:rest<-0.5?`déjà sur le compte −${eur(-rest)}`:""].filter(Boolean).join(" · ");
          return `<div class="row"><span>→ ${lbl(x)}${parts?`<div class="small muted">${parts}</div>`:""}</span><span class="amt"><b>${eur(Math.ceil(send(x)))}</b></span></div>`}).join("")||`<div class="small muted">Aucun virement nécessaire.</div>`}
        ${tr.length?`<div class="row" style="border-top:1px solid var(--line);padding-top:6px;margin-top:4px"><span><b>Total à virer</b></span><span class="amt"><b>${eur(tot)}</b></span></div>`:""}
        ${contrib!=null&&Math.abs(contrib-p.accs.filter(x=>ownerOf(x.a)==="commun").reduce((s,x)=>s+send(x),0))>1?`<div class="row small"><span class="muted">Pour info, prévu dans son tableau pour le commun</span><span class="amt">${eur(contrib)}</span></div>`:""}
        ${savL.map(g=>`<div class="row"><span>→ Épargne : ${esc(g.name)}${g.place?` <span class="muted">(${esc(g.place)})</span>`:""}</span><span class="amt"><b>${eur(Math.ceil(goalMonthly(g)*goalShare(g,W)))}</b></span></div>`).join("")}
        ${salNeed?`<div class="row small"><span class="muted">Prélèvements sur ${esc(sal.a.name)}</span><span class="amt">${eur(salNeed)}</span></div>`:""}
        ${loose?`<div class="row small"><span class="muted">Charges perso sans compte précisé</span><span class="amt">${eur(loose)}</span></div>`:""}
      </div>
      <div class="alert" style="--ac:var(--${left<0?"bad":left<rev*.1?"warn":"good"})"><span>Reste pour le mois : <b>${eur(left)}</b>${left<0?` : le salaire ne couvre pas toute la part de ${name}, il manque ${eur(-left)}.`:"."}</span></div>
    </div>`};
  return `
  <div class="card"><div class="head"><h2>${ahead?`Avec la paie de fin ${MN[+CUR.slice(5)-1].toLowerCase()}, pour ${mLabel(tk).toLowerCase()}`:`Virements à faire en ${mLabel(tk).toLowerCase()}`}</h2><span class="small muted">marge de sécurité ${eur(p.margin,0)} par compte</span></div>
    <p class="small muted" style="margin:6px 0 0">${p.isCur?"Calculé avec les soldes saisis ce mois-ci dans l'onglet Comptes et les prélèvements qui restent à passer. Sans solde du mois, c'est le total du mois.":"Prévision pour le mois complet, à partir des charges fixes et des prévisionnels."} Les charges communes sont partagées à ${Math.round((S.settings.splitQ??.5)*100)} / ${100-Math.round((S.settings.splitQ??.5)*100)}.</p>
    ${envMoveBox(tk)}
    ${p.unassigned.length?`<div class="alert" style="--ac:var(--warn);margin-top:10px"><span><b>${p.unassigned.length} charge${p.unassigned.length>1?"s":""} commune${p.unassigned.length>1?"s":""} sans compte</b> (${p.unassigned.map(r=>esc(r.name)).join(", ")}) : choisis leur compte dans Charges fixes.</span></div>`:""}
  </div>
  <div class="people">${seeW("q")?person("q","quentin","Quentin"):""}${seeW("j")?person("j","juliette","Juliette"):""}</div>
  <div class="acc-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))">${p.accs.map(x=>`<div class="card acc">
    <div class="head"><div style="display:flex;gap:10px;align-items:center">${bankBadge(x.a.bank)}<div><h3>${esc(x.a.name)}</h3><div class="small muted">${x.useBal?`solde ${eur(x.a.balance)}`:x.a.balance!=null?`solde du ${new Date(x.a.updatedAt).toLocaleDateString("fr-FR")} non utilisé`:"solde non saisi"}</div></div></div>
      <span class="pill ${x.low<0?"bad":"good"}">${x.low<0?"Découvert prévu":"Couvert"}</span></div>
    <div class="rows small">
      <div class="row"><span class="muted">Prélèvements du mois</span><span class="amt">${eur(x.need)}</span></div>
      ${x.useBal?`<div class="row"><span class="muted">Encore à passer</span><span class="amt">${eur(x.rest)}</span></div>`:""}
      <div class="row"><span><b>${x.a.salary?"À garder dessus":"À virer"}</b></span><span class="amt"><b>${eur(Math.ceil(x.toSend))}</b></span></div>
      ${x.a.kind==="joint"&&x.toSend>0?`<div class="row"><span class="muted">dont Quentin / Juliette</span><span class="amt">${eur(Math.ceil(x.sendQ),0)} / ${eur(Math.ceil(x.sendJ),0)}</span></div>`:""}
    </div>
    ${x.tl.length?`<details${x.tl.length<=6?" open":""}><summary class="small">Calendrier des prélèvements</summary><div class="rows small" style="margin-top:8px">${x.tl.map(c=>`<div class="row"><span><span class="num muted">${c.day?String(c.day).padStart(2,"0"):"??"}</span> ${esc(c.name)}</span><span class="amt">−${eur(c.amt)} <span class="muted" style="color:${c.after<0?"var(--bad)":""}">→ ${eur(c.after,0)}</span></span></div>`).join("")}</div></details>`:""}
    ${x.undated?`<div class="small muted">${x.undated} prélèvement${x.undated>1?"s":""} sans date : ajoute le jour dans Charges fixes pour un calendrier précis.</div>`:""}
  </div>`).join("")}</div>
  <div class="card"><h3>Réglages</h3>
    <form class="form" id="planForm" style="margin-top:10px">
      <label>Marge de sécurité par compte (€)<input id="pMargin" type="number" step="1" inputmode="decimal" value="${p.margin}"></label>
      <label>Part de Quentin dans le commun (%)<input id="pSplit" type="number" step="1" min="0" max="100" inputmode="decimal" value="${Math.round((S.settings.splitQ??.5)*100)}"></label>
      <button class="btn" type="submit">Enregistrer</button>
    </form>
    <div style="margin-top:16px;display:grid;gap:8px"><div class="label">Achats sur tes comptes partagés 50/50</div>
      <p class="small muted" style="margin:0">Pour les achats importés de tes relevés (ta carte surtout), les catégories cochées comptent en commun, les autres pour toi seul. Les dépenses saisies à la main gardent qui a payé.</p>
      <div style="display:flex;flex-wrap:wrap;gap:6px 14px">${CATS.filter(c=>!["Logement","Internet & téléphone","Impôts & cotisations","Crédits & dettes","Épargne & projets","Assurances"].includes(c)).map(c=>`<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-sc="${c}" ${sharedCats().includes(c)?"checked":""}> ${c}</label>`).join("")}</div></div></div>`;
}
/* ---------- analyse des dépenses réelles et épargne ---------- */
const BNPL=/paypal|scalapay|klarna|shein|iphone|cofidis|oney|floa|alma|sofinco|cetelem|personal finance|bnp pf|franfinance|cofinoga|younited|financo|credit moderne|carrefour banque/;
const VIDEO=/canal|disney|m6|tf1|youtube|netflix|prime|paramount|\bmax\b|ocs|crunchy|adn/i;
function merchant(l){let n=String(l||"").replace(/^(PRLV SEPA|PRLV|CARTE \d\d\/\d\d\/\d\d)\s+/i,"").replace(/^(SEPA|PRELEVEMENT|PRÉLÈVEMENT|ECHEANCE|ÉCHÉANCE)\s+/i,"").replace(/[*#]/g," ").replace(/\b\d[\d\s-]*\b/g," ").replace(/\s+/g," ").trim();
  const w=n.split(" ").slice(0,2).join(" ");return w.toLowerCase().replace(/(^|\s)\S/g,c=>c.toUpperCase())||"Autre"}
// v : "dois" = à réduire en priorité, "peux" = marge possible, "ess" = essentiel, à surveiller ; cut = objectif proposé (part du montant actuel)
const POSTES=[
 {k:"fastfood",t:"Fast-food & livraison",v:"dois",cut:.4,tip:"Le poste le plus simple à couper : 2 ou 3 repas préparés d'avance pour les soirs pressés, et la livraison une fois par semaine au plus."},
 {k:"shopping",t:"Shopping & achats en ligne",v:"dois",cut:.5,tip:"Attendre 48 h avant tout achat non prévu, et retirer la carte enregistrée sur Amazon, Zalando et eBay."},
 {k:"resto",t:"Restaurants & cafés",v:"peux",cut:.7,tip:"Fixer un nombre de sorties par mois plutôt qu'un montant : deux bons restos à deux plutôt que plusieurs repas pris sur le pouce."},
 {k:"loisirs",t:"Loisirs & sorties",v:"peux",cut:.8,tip:"Garder ce qui compte vraiment, couper ce qui se fait par habitude."},
 {k:"apps",t:"Achats Apple & applis",v:"peux",cut:.3,tip:"Petits achats intégrés et abonnements oubliés : à vérifier dans Réglages › ton nom › Abonnements sur l'iPhone."},
 {k:"carburant",t:"Carburant",v:"peux",cut:.9,tip:"Total reste le bon choix avec ses prix plafonnés. Le levier, c'est le nombre de litres : grouper les trajets, covoiturer quand c'est possible, et vérifier la pression des pneus."},
 {k:"peage",t:"Péage",v:"peux",cut:1,tip:"Occasionnel, partagé à deux : éviter l'autoroute quand le trajet le permet."},
 {k:"transp",t:"Autres transports",v:"ess",cut:1},
 {k:"entretien",t:"Entretien voiture",v:"ess",cut:1},
 {k:"courses",t:"Courses",v:"ess",cut:1},
 {k:"sante",t:"Santé & beauté",v:"ess",cut:1},
 {k:"dons",t:"Dons",v:"ess",cut:1},
 {k:"autres",t:"Divers",v:"peux",cut:.8,tip:"Petites dépenses sans catégorie claire."},
];
function poste(e){const n=norm(e.label),c=e.cat;
  if(/fondation|croix rouge|restos du coeur|unicef|telethon/.test(n))return "dons";
  if(c==="Transport"){if(/peage|autoroute|sanef|aprr|vinci|cofiroute|telepeage/.test(n))return "peage";
    if(/total|esso|station|shell|avia|\bbp\b|carbu|dyneff|intermarche|leclerc|auchan|carrefour|super u/.test(n))return "carburant";
    if(/piece|elephant|vigas|garage|norauto|feu vert|speedy|lavage|controle|midas|pneu/.test(n))return "entretien";
    return /areas|aire/.test(n)?"fastfood":"transp"}
  if(c==="Restaurants")return /burger|mc ?do|mcdo|kfc|uber|eats|deliveroo|quick|friterie|tacos|subway|pizza|kebab|five guys|cookie|o tacos/.test(n)?"fastfood":"resto";
  return {Courses:"courses",Shopping:"shopping",Loisirs:"loisirs","Santé":"sante",Abonnements:"apps"}[c]||"autres"}
const shOf=(who,p,sq)=>who==="f"?1:who==="q"?(p==="commun"?sq:p==="quentin"?1:0):(p==="commun"?1-sq:p==="juliette"?1:0);
/* objectifs d'épargne */
const goalLeft=g=>Math.max(0,(+g.target||0)-(+g.saved||0));
function goalMonthly(g){const left=goalLeft(g);if(!left)return 0;if(g.deadline){const n=monthsBetween(baseM(),g.deadline)+1;return n>0?left/n:left}return +g.monthly||0}
const goalShare=(g,W)=>shOf(W,g.payer,S.settings.splitQ??.5);
const goalsFor=(k,W)=>(S.goals||[]).filter(g=>goalLeft(g)>0&&(!g.deadline||k<=g.deadline)).reduce((s,g)=>s+goalMonthly(g)*goalShare(g,W),0);
function analyseData(){
  const sq=S.settings.splitQ??.5, bm=baseM();
  // mois complets seulement : la première opération importée doit dater de la première semaine
  const first={};S.expenses.filter(e=>!e.internal).forEach(e=>{if(!first[e.month]||e.date<first[e.month])first[e.month]=e.date});
  const months=Object.keys(first).filter(m=>m<CUR&&+first[m].slice(8)<=7).sort().slice(-3), n=months.length||1;
  const fixedSkip=e=>{const t=norm(e.label);return S.recurring.some(r=>r.active&&!r.budget&&(r.match||[]).some(m=>m&&t.includes(m)))};
  const ex=S.expenses.filter(e=>months.includes(e.month)&&!e.internal&&!fixedSkip(e)&&e.cat!=="Frais professionnels");
  const P={};POSTES.forEach(p=>P[p.k]={...p,cur:{f:0,q:0,j:0},list:[],count:0});
  ex.forEach(e=>{const p=P[poste(e)],v=+e.amount||0;p.count++;p.list.push(e);for(const w of["f","q","j"])p.cur[w]+=v*shOf(w,e.payer,sq)/n});
  // charges fixes qui se réduisent
  const mAmt=r=>everyOf(r)>1?(+r.amount||0)/everyOf(r):amtFor(r,bm);
  const recs=S.recurring.filter(r=>r.active&&!finished(r));
  const isFee=r=>/frais|tenue de compte/i.test(r.name);
  const subs=recs.filter(r=>r.cat==="Abonnements"&&mAmt(r)>0).sort((a,b)=>mAmt(b)-mAmt(a));
  const credits=recs.filter(r=>isCredit(r)&&amtFor(r,bm)>0).sort((a,b)=>amtFor(b,bm)-amtFor(a,bm));
  const fees=recs.filter(r=>isFee(r)&&mAmt(r)>0);
  const sum=(l,f,w)=>l.reduce((s,r)=>s+f(r)*shOf(w,r.payer,sq),0);
  const cw=(l,f)=>({f:sum(l,f,"f"),q:sum(l,f,"q"),j:sum(l,f,"j")});
  const vids=subs.filter(r=>VIDEO.test(r.name));
  const tg=S.settings.targets||{}, r5=v=>Math.round(v/5)*5;
  const budC=+(S.settings.budgets?.Courses||600);
  const rows=POSTES.filter(p=>P[p.k].cur.f>0.5).map(p=>{const x=P[p.k];
    const def=p.k==="courses"?budC:p.cut>=1?Math.round(x.cur.f):r5(x.cur.f*p.cut);
    return{...x,tgt:tg[p.k]!=null?+tg[p.k]:def,editable:p.v!=="ess"||p.k==="courses",card:true}});
  const kept=vids.slice(0,2);
  if(subs.length)rows.push({k:"abos",t:"Abonnements",v:"peux",cur:cw(subs,mAmt),tgt:tg.abos!=null?+tg.abos:Math.round(sum(subs,mAmt,"f")-sum(vids.slice(2),mAmt,"f")),editable:true,
    tip:`${subs.length} abonnements, dont ${vids.length} services vidéo (${vids.map(r=>esc(r.name)).join(", ")}). Garder deux services à la fois${kept.length?` (par exemple ${kept.map(r=>esc(r.name)).join(" et ")})`:""} et alterner selon les séries.`,list:subs.map(r=>({label:r.name,amount:mAmt(r),payer:r.payer,rec:true}))});
  if(fees.length)rows.push({k:"frais",t:"Frais bancaires",v:"peux",cur:cw(fees,mAmt),tgt:tg.frais!=null?+tg.frais:0,editable:true,list:fees.map(r=>({label:r.name,amount:mAmt(r),payer:r.payer,rec:true})),
    tip:`${fees.map(r=>`${esc(r.name)} ${eur(mAmt(r))}`).join(", ")}. Une carte gratuite (Boursobank Welcome, Revolut Standard, Hello bank) fait le même travail au quotidien.`});
  if(credits.length){const later=shiftM(bm,6);const cur=cw(credits,r=>amtFor(r,bm)),after=cw(credits,r=>amtFor(r,later));
    rows.push({k:"credits",t:"Crédits & paiements en plusieurs fois",v:"dois",cur,tgt:after.f,freed:true,editable:false,
      tip:`Ne plus ouvrir de paiement en 4× ni de crédit conso : chaque nouvel achat fractionné repousse l'épargne de plusieurs mois. D'ici ${mLabel(later).toLowerCase()}, les fins prévues libèrent ${eur(cur.f-after.f,0)} par mois pour le foyer.`,
      list:credits.map(r=>({label:r.name+(r.until?` · fin ${SH[+r.until.slice(5)-1]} ${r.until.slice(2,4)}`:""),amount:amtFor(r,bm),payer:r.payer,rec:true}))})}
  rows.forEach(r=>{r.gain={};const ratio=w=>r.cur.f?r.cur[w]/r.cur.f:0;
    for(const w of["f","q","j"])r.gain[w]=Math.max(0,r.cur[w]-r.tgt*ratio(w))});
  // capacité d'épargne : reste après charges fixes (prévisionnel) moins dépenses courantes moyennes hors courses (déjà dans le budget de 600 €)
  const cap={},capCut={},need={},det={};
  const fixAt=(k,W)=>{let com=0,per=0,bud=0;S.recurring.filter(r=>r.active).forEach(r=>{const v=amtFor(r,k);if(!v)return;const sh=shOf(W,r.payer,sq);if(!sh)return;if(r.payer==="commun"){com+=v*sh;if(r.budget)bud+=v*sh}else per+=v*sh});return{com,per,bud}};
  const courantOf=W=>rows.filter(r=>r.card&&r.k!=="courses").reduce((s,r)=>s+r.cur[W],0);
  const overOf=W=>Math.max(0,(P.courses.cur[W]||0)-budC*shOf(W,"commun",sq));
  // seules les charges fixes comptent pour l'épargne : les réductions retenues sont celles des charges fixes (abonnements, frais)
  const hid=S.settings.hidden||[];rows.forEach(r=>r.hidden=hid.includes(r.k));
  const gainsOf=W=>rows.reduce((s,r)=>s+(r.freed||r.card||r.hidden?0:r.gain[W]),0);
  for(const W of["q","j"]){const fx=fixAt(bm,W),rev=revFor(bm,W);
    det[W]={rev,...fx,courant:courantOf(W),over:overOf(W),gains:gainsOf(W)};
    cap[W]=rev-fx.com-fx.per;capCut[W]=cap[W]+det[W].gains;need[W]=goalsFor(bm,W)}
  det.f={};for(const k of Object.keys(det.q))det.f[k]=det.q[k]+det.j[k];
  for(const o of[cap,capCut,need])o.f=o.q+o.j;
  // projection sur 12 mois : les crédits qui se terminent augmentent la marge d'eux-mêmes
  const proj=[...Array(12)].map((_,i)=>{const k=shiftM(bm,i);const o={k};
    for(const W of["q","j"]){const fx=fixAt(k,W);o[W]=revFor(k,W)-fx.com-fx.per;o[W+"c"]=o[W]+det[W].gains;o[W+"g"]=goalsFor(k,W)}
    o.f=o.q+o.j;o.fc=o.qc+o.jc;o.fg=o.qg+o.jg;return o});
  return{months,n,ex,P,rows,cap,capCut,need,bm,sq,subs,credits,det,proj};
}
// bouton de suppression en deux temps : l'état « à confirmer » est gardé hors du DOM, pour survivre aux rafraîchissements
const isPend=k=>S.pending&&S.pending.k===k&&S.pending.until>Date.now();
const delBtn=(attr,k,label)=>isPend(k)?`<button class="goal-del confirm" ${attr} aria-label="Confirmer : ${esc(label)}">Supprimer ?</button>`:`<button class="goal-del" ${attr} aria-label="${esc(label)}">✕</button>`;
function askConfirm(k){S.pending={k,until:Date.now()+5000};render();clearTimeout(askConfirm.t);askConfirm.t=setTimeout(()=>{if(S.pending&&S.pending.k===k){S.pending=null;render()}},5100)}
// montant maximum atteignable à une date : tout ce qui reste après les charges fixes, mois par mois, moins les autres objectifs
function capAt(k,W){const sq=S.settings.splitQ??.5;return revFor(k,W)-S.recurring.filter(r=>r.active).reduce((s,r)=>s+amtFor(r,k)*shOf(W,r.payer,sq),0)}
function maxBy(deadline,payer,skipId,saved=0){if(!/^\d{4}-\d{2}$/.test(deadline||""))return null;const bm=baseM();const n=monthsBetween(bm,deadline)+1;if(n<1)return null;
  const Ws=payer==="commun"?["q","j"]:[payer==="juliette"?"j":"q"];let tot=+saved||0;
  for(let i=0;i<n;i++){const k=shiftM(bm,i);for(const W of Ws){const ess=(S._ess||{})[W]||0;const others=(S.goals||[]).filter(g=>g.id!==skipId&&goalLeft(g)>0&&(!g.deadline||k<=g.deadline)).reduce((s,g)=>s+goalMonthly(g)*goalShare(g,W),0);tot+=Math.max(0,capAt(k,W)-ess-others)}}
  return{tot,n}}
function goalCard(A,sk){
  const goals=(S.goals||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));
  const sq=A.sq, foyerFix=S.recurring.filter(r=>r.active).reduce((s,r)=>s+amtFor(r,A.bm),0);
  const sug=Math.ceil(foyerFix*3/100)*100;
  const hasPrec=goals.some(g=>/pr[eé]caution|urgence|coussin/i.test(g.name));
  const who={f:"le foyer",q:"Quentin",j:"Juliette"}[sk];
  const one=g=>{const left=goalLeft(g),pct=g.target?Math.min(100,(+g.saved||0)/g.target*100):0,m=goalMonthly(g);
    const eta=!g.deadline&&m>0?shiftM(A.bm,Math.ceil(left/m)-1):null;
    const late=g.deadline&&monthsBetween(A.bm,g.deadline)<0&&left>0;
    const pc=g.payer==="commun"?"c":g.payer==="juliette"?"j":"q";
    return `<div class="goal${g.payer==="juliette"?" jrow":""}">
      <div class="goal-h"><span><b>${esc(g.name)}</b> <span class="pill ${pc}">${g.payer==="commun"?"Commun":PAYERS[g.payer]}</span></span><span class="amt"><b>${eur(+g.saved||0,0)}</b> <span class="muted">/ ${eur(+g.target||0,0)}</span>${delBtn(`data-gdel="${g.id}"`,"g:"+g.id,"Supprimer "+g.name)}</span></div>
      <div class="bar" style="margin:8px 0 6px"><i style="width:${pct}%;background:var(--${left?"good":"good"})"></i></div>
      <div class="small muted">${!left?`<b style="color:var(--good)">Objectif atteint</b>`:late?`<b style="color:var(--bad)">Échéance dépassée</b>, il reste ${eur(left,0)}`:g.deadline?`Pour ${mLabel(g.deadline).toLowerCase()} : <b>${eur(m,0)} par mois</b>${g.payer==="commun"?` (Quentin ${eur(m*sq,0)}, Juliette ${eur(m*(1-sq),0)})`:""}`:m?`${eur(m,0)} par mois, atteint vers ${mLabel(eta).toLowerCase()}`:`Ajoute une échéance ou un montant par mois`}${g.place?` · sur ${esc(g.place)}`:""}</div>
      <div class="goal-a">
        <input class="inl" id="gv-${g.id}" type="number" step="0.01" inputmode="decimal" placeholder="Montant" aria-label="Montant mis de côté pour ${esc(g.name)}">
        <button class="btn" data-gadd="${g.id}">Mettre de côté</button>
        <details class="rowctl" ${S.openGoal===g.id?"open":""} data-og="${g.id}"><summary class="small muted"><span class="edit">modifier</span></summary>
          <div class="goal-e">
          <label class="small muted">Objectif <input class="inl" type="number" step="1" data-gf="${g.id}|target" value="${+g.target||""}"></label>
          <label class="small muted">Déjà de côté <input class="inl" type="number" step="0.01" data-gf="${g.id}|saved" value="${+g.saved||0}"></label>
          <label class="small muted">Pour <input type="month" data-gf="${g.id}|deadline" value="${g.deadline||""}"></label>
          <label class="small muted">ou par mois <input class="inl" type="number" step="1" data-gf="${g.id}|monthly" value="${+g.monthly||""}"></label>
          ${isPend("r:"+g.id)?`<button class="btn small" data-greset="${g.id}" style="background:var(--bad);color:#fff;border-color:var(--bad)">Confirmer la remise à zéro</button>`:`<button class="btn ghost small" data-greset="${g.id}">Remettre à zéro</button>`}
          <label class="small muted">Placé sur <input data-gf="${g.id}|place" value="${esc(g.place||"")}" placeholder="Livret A" style="width:120px;padding:5px 8px"></label>
          </div></details>
      </div>
      ${(g.history||[]).length?`<details class="cutdet" style="margin-top:8px"><summary class="small"><span class="edit">voir les versements (${g.history.length})</span></summary><div class="rows small" style="margin-top:6px">${g.history.slice().reverse().map(h=>`<div class="row"><span class="muted">${new Date(h.d).toLocaleDateString("fr-FR")}</span><span class="amt" style="color:var(--${h.v<0?"bad":"good"})">${h.v>0?"+":""}${eur(h.v)}</span></div>`).join("")}</div></details>`:""}
      ${(()=>{const mx=g.deadline&&goalLeft(g)?maxBy(g.deadline,g.payer,g.id,g.saved):null;return mx?`<div class="small" style="margin-top:6px">Maximum possible d'ici ${mLabel(g.deadline).toLowerCase()} : <b>${eur(mx.tot,0)}</b>${mx.tot<(+g.target||0)?` <span style="color:var(--bad)">· objectif trop haut de ${eur(g.target-mx.tot,0)}</span>`:""}</div>`:""})()}
      <div class="small muted" style="margin-top:6px">${goalLeft(g)?`Reste ${eur(goalLeft(g),0)} à mettre de côté`:""}${g.created?` · créé le ${new Date(g.created).toLocaleDateString("fr-FR")}`:""}</div></div>`};
  const state=A.need[sk]<=A.cap[sk]+.5?"good":A.need[sk]<=A.capCut[sk]+.5?"warn":"bad";
  return `<div class="card"><div class="head"><h2>Objectifs d'épargne</h2>${goals.length?`<span class="pill ${state}">${state==="good"?"Tenable":state==="warn"?"Tenable en allégeant les abonnements":"Trop ambitieux"}</span>`:""}</div>
    ${goals.length?`<p class="small muted" style="margin:6px 0 12px">Pour tenir les échéances, ${who} doit mettre <b>${eur(A.need[sk],0)} par mois</b> de côté. Après les charges fixes, il reste ${eur(A.cap[sk],0)} par mois ; ${eur(A.capCut[sk],0)} en allégeant les abonnements et frais. ${state==="bad"?"Repousse une échéance ou baisse un montant.":""} Les objectifs sont comptés dans le Plan et le Prévisionnel.</p>`:`<p class="small muted" style="margin:6px 0 12px">Un objectif avec un montant et une date donne le montant à mettre de côté chaque mois. Il est ensuite ajouté au Plan et au Prévisionnel, comme une charge.</p>`}
    ${!hasPrec&&sug>0&&!S.settings.noPrec?`<div class="alert" style="--ac:var(--good);margin-bottom:12px"><span><b>Commencer par une épargne de précaution</b> : environ 3 mois de charges fixes, soit ${eur(sug,0)}, pour encaisser un imprévu (voiture, panne) sans crédit ni paiement en 4×. <button class="btn" data-gsug="${sug}" data-gm="${Math.max(50,Math.round(A.capCut.f*.4/10)*10)}" style="margin-top:6px">Créer cet objectif</button> <button class="btn ghost" data-noprec="1" style="margin-top:6px">Non merci</button></span></div>`:""}
    <div class="goals">${goals.map(one).join("")}</div>
    <details class="addgoal"${goals.length?"":" open"}><summary class="small"><b>＋ Nouvel objectif</b></summary>
    <form class="form" id="goalForm" style="margin-top:10px">
      <label>Nom<input id="gName" required placeholder="Vacances été 2027"></label>
      <label>Montant visé<input id="gTarget" type="number" step="1" inputmode="decimal" required placeholder="2000"></label>
      <label>Déjà de côté<input id="gSaved" type="number" step="0.01" inputmode="decimal" placeholder="0"></label>
      <label>Pour quand<input id="gDeadline" type="month" value="${shiftM(A.bm,11)}"></label>
      <div id="gMax" class="small" style="grid-column:1/-1">${(()=>{const mx=maxBy(shiftM(A.bm,11),"commun");return mx?`Au maximum d'ici ${mLabel(shiftM(A.bm,11)).toLowerCase()} : <b>${eur(mx.tot,0)}</b>`:""})()}</div>
      <label>Pour qui<select id="gPayer"><option value="commun">Commun (partagé ${Math.round(sq*100)}/${100-Math.round(sq*100)})</option>${["quentin","juliette"].filter(w=>!PRIV()||w===S.me).map(w=>`<option value="${w}">${PAYERS[w]}</option>`).join("")}</select></label>
      <label>Placé sur <span class="small">(facultatif)</span><input id="gPlace" placeholder="Livret A"></label>
      <p class="small muted" style="grid-column:1/-1;margin:0">Le maximum, mois par mois jusqu'à la date : revenus du prévisionnel, moins les charges fixes du prévisionnel (crédits qui se terminent compris), moins l'indispensable${(S._ess&&S._ess.list.length)?` (${S._ess.list.map(x=>`${esc(x.t.toLowerCase())} ${eur(x.v,0)}`).join(", ")} par mois, d'après tes relevés)`:" (carburant…)"}, moins vos autres objectifs. Fast-food, restos, shopping, péage et loisirs ne sont pas gardés : ce que vous y dépensez sort de ce maximum.</p>
      <button class="btn primary" type="submit">Créer</button>
    </form></details></div>`;
}
/* ---------- sortie du débit différé ---------- */
// cartes encore en différé : achats moyens par mois (ce qui sera payé deux fois le mois de la bascule)
const amexM=k=>(S.mine&&S.mine[k])||S.settings[k]||null;
const amexKnown=()=>S.expenses.some(e=>e.amex)||!!amexM("amexFreeUntil");
// l'Amex devient payante : rappel dès le mois d'avant, jusqu'à ce qu'elle soit annulée
function amexAlert(){const f=amexM("amexFreeUntil");if(!f||amexM("amexCancelled")||CUR<shiftM(f,-1))return "";const late=CUR>f;
  return `<div class="alert" style="--ac:var(--${late?"bad":"warn"})"><span><b>American Express</b> : ${late?`la carte est payante depuis ${mLabel(shiftM(f,1)).toLowerCase()}`:`gratuite jusqu'en ${mLabel(f).toLowerCase()}, la cotisation arrive ensuite`}. Pense à l'annuler (appli Amex ou service client), après le dernier prélèvement. <button class="btn small" data-amexcancel="1" style="margin-left:4px">C'est annulée</button></span></div>`}
function deferredSources(){const out=[],last3=[1,2,3].map(i=>shiftM(CUR,-i)),sq=S.settings.splitQ??.5,bc=budgetCats(CUR);
  // moyenne mensuelle (mois avec des achats) : total, courses, communes, part de chacun
  const avg=list=>{const ms=last3.map(k=>list.filter(e=>e.month===k)).filter(l=>l.length),n=ms.length||1,sum=f=>ms.reduce((s,l)=>s+l.reduce((t,e)=>t+f(e),0),0)/n,A=e=>+e.amount||0;
    const q=sum(e=>e.payer==="commun"?A(e)*sq:e.payer==="quentin"?A(e):0),tot=sum(A);
    return{avg:tot,q,j:tot-q,courses:sum(e=>bc.has(e.cat)?A(e):0),commun:sum(e=>e.payer==="commun"?A(e):0),moi:sum(e=>e.payer===(S.me||"quentin")?A(e):0),autre:sum(e=>e.payer===OTHER()?A(e):0)}};
  for(const a of S.accounts.filter(a=>a.deferredCard&&(!PRIV()||ownerOf(a)===S.me))){if(a.deferredUntil&&a.deferredUntil<shiftM(CUR,-1))continue;
    out.push({k:"acc",id:a.id,name:a.name,...avg(S.expenses.filter(e=>e.account===a.id&&!e.internal)),until:a.deferredUntil||null})}
  // Amex : plus rien de prélevé depuis 45 jours = carte déjà arrêtée
  const ax=S.expenses.filter(e=>e.amex),au=(S.mine&&S.mine.amexUntil)||S.settings.amexUntil||null,lastAx=ax.reduce((m,e)=>e.date>m?e.date:m,"");
  const recent=lastAx&&(Date.now()-new Date(lastAx+"T12:00:00"))<45*864e5&&new Set(ax.filter(e=>last3.concat(CUR).includes(e.month)).map(e=>e.month)).size>=2;
  if(ax.length&&recent&&!(au&&au<shiftM(CUR,-1)))out.push({k:"amex",id:"amex",name:"American Express",...avg(ax),until:au});
  return out}
// zéro découvert, puis épargne au maximum : conseils tirés des comptes
function vZero(){const accs=S.accounts.filter(a=>!a.deferredCard&&a.kind!=="joint"&&(!PRIV()||ownerOf(a)===S.me));
  const bad=accs.filter(a=>(a.balance!=null&&a.balance<0)||((f=>f&&f.end<0)(forecast(a))));
  const ms=[1,2,3].map(i=>shiftM(CUR,-i)),spend=accs.filter(a=>!a.notDaily).map(a=>({a,v:ms.map(k=>S.expenses.filter(e=>e.account===a.id&&e.month===k&&isBuy(e)).reduce((s,e)=>s+(+e.amount||0),0)).reduce((s,x)=>s+x,0)/3})).filter(x=>x.v>=20).sort((x,y)=>y.v-x.v);
  const mg=+(S.settings.margin??50),adv=marginAdvice(),pk=baseM(),pl=plan(pk);
  const W=PRIV()?MYW():null,sends=pl.accs.filter(x=>x.toSend>0&&(!PRIV()||ownerOf(x.a)===S.me||ownerOf(x.a)==="commun"));
  const left=[1,2,3].map(i=>monthData(shiftM(CUR,-i))).map(md=>W?md["reste"+W.toUpperCase()]:md.resteQ+md.resteJ).filter(x=>isFinite(x));
  const avgLeft=left.length?left.reduce((s,x)=>s+x,0)/left.length:0,save=Math.max(0,Math.floor(avgLeft*.8/10)*10);
  if(!bad.length&&!spend.length&&!sends.length)return "";let n=0;
  return `<div class="card"><h2>Zéro découvert, épargne au maximum</h2>
    <p class="small muted" style="margin:6px 0 10px">${bad.length?`${bad.map(a=>esc(a.name)).join(" et ")} ${bad.length>1?"sont":"est"} ou ${bad.length>1?"seront":"sera"} à découvert ce mois-ci. Touche « Pourquoi ? » sous l'alerte de l'Aperçu pour le détail. Voici comment l'éviter :`:"Pas de découvert en vue. Pour que ça dure et pour épargner le plus possible :"}</p>
    <div class="rows small" style="gap:10px">
      ${spend.length>1?`<div><b>${++n}. Un seul compte pour le quotidien.</b> Tu paies des achats avec ${spend.length} comptes (${spend.map(x=>`${esc(x.a.name)} ~${eur(x.v,0)}/mois <button class="linkbtn" data-notdaily="${x.a.id}">pas des achats ?</button>`).join(", ")}). Garde une seule carte pour les courses, l'essence et les loisirs, et laisse les autres comptes aux prélèvements : chacun reçoit alors juste ce qu'il faut, et rien ne vient le vider.</div>`:spend.length?`<div><b>${++n}. Le compte du quotidien.</b> ${esc(spend[0].a.name)} paie environ ${eur(spend[0].v,0)} d'achats par mois <button class="btn small ghost" data-notdaily="${spend[0].a.id}">Pas des achats</button> : ne lui rattache plus de prélèvements, ou fais-lui venir ce montant en plus.</div>`:""}
      ${adv>mg?`<div><b>${++n}. Une marge à la hauteur.</b> La marge de sécurité est de ${eur(mg,0)} par compte, mais jusqu'à ${eur(adv,0)} d'achats passent chaque mois sur un compte à prélèvements. <button class="btn small" data-setmargin="${adv}">Passer la marge à ${eur(adv,0)}</button></div>`:""}
      ${sends.length?`<div><b>${++n}. Des virements permanents le lendemain de la paie.</b> Programme-les une fois dans ta banque, et plus rien n'est oublié : ${sends.map(x=>`${esc(x.a.name)} ${eur(Math.ceil(x.toSend/10)*10,0)}`).join(", ")} (montants du Plan pour ${mLabel(pk).toLowerCase()}).</div>`:""}
      <div><b>${++n}. Les prélèvements regroupés juste après la paie.</b> Demande aux organismes (loyer, assurances, crédits) de prélever entre le 1er et le 10 : l'argent est là quand ils passent.</div>
      ${save>0?`<div><b>${++n}. Épargne automatique.</b> Ces derniers mois, il te restait en moyenne ${eur(avgLeft,0)} à la fin du mois. Mets-en ${eur(save,0)} de côté par virement permanent dès la paie, et pas « ce qui reste » à la fin.</div>`:`<div><b>${++n}. Épargne.</b> Une fois les découverts finis, mets de côté dès la paie, même 50 €, par virement permanent : c'est ce qui marche le mieux.</div>`}
    </div></div>`}
// enveloppes (Courses 600 €…) : tous les achats de la catégorie, quel que soit le compte (carte Ultim comprise), déduits du montant prévu
function envData(r,k){const v=amtFor(r,k),A=e=>+e.amount||0;
  const enc=S.accounts.filter(a=>a.deferredCard).flatMap(a=>cardOps(a).filter(e=>e.pending&&!e.nodetail).map(e=>({...e,account:a.id})));
  const l=S.expenses.filter(e=>e.month===k&&!e.internal&&e.cat===r.cat).concat(enc.filter(e=>e.month===k&&e.cat===r.cat)),sp=l.reduce((t,e)=>t+A(e),0);
  const byAcc={};l.forEach(e=>byAcc[e.account||"-"]=(byAcc[e.account||"-"]||0)+A(e));return{v,l,sp,left:v-sp,byAcc}}
function vEnv(){const k=CUR,envs=S.recurring.filter(r=>r.active&&r.budget&&amtFor(r,k)>0&&seeW(r.payer==="juliette"?"j":r.payer==="quentin"?"q":MYW()));if(!envs.length)return "";
  const d0=now.getDate(),dim=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),sq=S.settings.splitQ??.5;
  return envs.map(r=>{const d=envData(r,k);const pct=Math.min(100,d.sp/d.v*100),proj=d0>=5&&d0<dim?d.sp/d0*dim:d.sp,col=d.sp>d.v?"bad":proj>d.v*1.05?"warn":"good";
    const past=[1,2,3].map(i=>envData(r,shiftM(k,-i))).filter(x=>x.l.length),avg=past.length?past.reduce((t,x)=>t+x.sp,0)/past.length:0;
    const shops={};[...d.l,...past.flatMap(x=>x.l)].forEach(e=>{const m=(merchant(e.label)||e.label).replace(/^carte\s+/i,"");(shops[m]=shops[m]||{n:0,v:0}).n++;shops[m].v+=+e.amount||0});
    const top=Object.entries(shops).sort((x,y)=>y[1].v-x[1].v).slice(0,4),trips=d.l.length,basket=trips?d.sp/trips:0;
    const accs=Object.entries(d.byAcc).sort((x,y)=>y[1]-x[1]).map(([id,v])=>{const a=S.accounts.find(x=>x.id===id);return{a,v}});
    // achats communs payés avec une carte perso : le compte joint doit les rembourser
    const refund=r.payer==="commun"?accs.filter(x=>x.a&&ownerOf(x.a)!=="commun"&&(!PRIV()||ownerOf(x.a)===S.me)):[];
    return `<div class="card"><h2>${esc(r.cat||r.name)} en ${MN[+k.slice(5)-1].toLowerCase()} : ${eur(d.sp,0)} sur ${eur(d.v,0)}</h2>
      <div class="bar" style="margin:10px 0 6px"><i style="width:${pct}%;background:var(--${col})"></i></div>
      <div class="small" style="display:flex;justify-content:space-between"><span>${d.left>=0?`Il reste <b>${eur(d.left,0)}</b> jusqu'à la fin ${MN[+k.slice(5)-1].toLowerCase().match(/^[aeiou]/)?"d'":"de "}${MN[+k.slice(5)-1].toLowerCase()}`:`<b style="color:var(--bad)">Dépassé de ${eur(-d.left,0)}</b>`}</span><span class="muted">${trips} achat${trips>1?"s":""}${trips?` · panier moyen ${eur(basket,0)}`:""}</span></div>
      ${proj>d.sp+5?`<div class="small muted" style="margin-top:4px">À ce rythme : environ ${eur(proj,0)} à la fin du mois${proj>d.v?`, soit ${eur(proj-d.v,0)} de trop. Pour tenir, ${eur(Math.max(0,d.left)/Math.max(1,(dim-d0)/7),0)} par semaine maximum d'ici la fin du mois.`:"."}</div>`:""}
      ${accs.length?`<div class="rows small" style="margin-top:10px">${accs.map(x=>`<div class="row"><span>${x.a?esc(x.a.name):"Sans compte"}${x.a&&x.a.deferredCard?` <span class="muted">· prélevé en ${MN[+shiftM(k,1).slice(5)-1].toLowerCase()}</span>`:""}</span><span class="amt">${eur(x.v)}</span></div>`).join("")}</div>`:""}
      ${refund.length?`<div class="small" style="margin-top:8px">→ ${refund.map(x=>`<b>${eur(x.v)}</b> de ${esc((r.cat||r.name).toLowerCase())} payées avec ${esc(x.a.name)}`).join(", ")} : ce sont des achats communs, à te faire rembourser par le compte joint (ou ${eur(refund.reduce((t,x)=>t+x.v,0)*(1-sq),0)} par ${PAYERS[OTHER()]||"l'autre"}, sa moitié).</div>`:""}
      ${top.length?`<div class="small" style="margin-top:8px"><b>Magasins</b> : ${top.map(([m,o])=>`${esc(m)} ${eur(o.v,0)} (${o.n}×)`).join(", ")}${avg?` · moyenne ${eur(avg,0)}/mois`:""}.</div>`:""}
    </div>`}).join("")}
// total d'un mois de carte, et qui doit quoi : à moi, commun (partagé), à l'autre (elle/il me rembourse)
// une liste ouverte reste ouverte quand l'écran se redessine (après chaque choix) ; « À toi » du mois en cours est ouverte la première fois
function openOnce(key){S.openDet=S.openDet||new Set();S.dkInit=S.dkInit||new Set();if(!S.dkInit.has(key)){S.dkInit.add(key);S.openDet.add(key)}}
function splitBox(l,k,st,sq,acc){if(!l.length)return "";
  // mois déjà prélevé : c'est payé, plus rien à attribuer, juste le total
  if(st==="déjà prélevé"){const T=l.reduce((t,e)=>t+(+e.amount||0),0);return `<div class="row small" style="margin:0 0 10px;padding:10px 14px;border-radius:16px;background:var(--soft,rgba(127,127,127,.08))"><span><b>Achats de ${MN[+k.slice(5)-1].toLowerCase()}</b> <span class="muted">· prélevés en ${MN[+shiftM(k,1).slice(5)-1].toLowerCase()}</span></span><span class="amt"><b>${eur(T)}</b></span></div>${(()=>{const fx=l.filter(e=>!e.nodetail);if(!fx.length)return "";
    // une erreur d'attribution sur un mois déjà payé se corrige encore ici
    return `<details class="pdet" ${dk("cb:"+k+":fix")} style="margin:-4px 0 10px"><summary class="small muted">Corriger à qui sont ces achats</summary><div class="rows small">${fx.map(e=>`<div class="row"><span>${e.date.slice(8,10)}/${e.date.slice(5,7)} ${esc((merchant(e.label)||e.label).replace(/^carte\s+/i,""))} <span class="amt">${eur(+e.amount||0)}</span></span>${payerSel(e)}</div>`).join("")}</div></details>`})()}`}const A=e=>+e.amount||0,me=S.me||"quentin",ot=OTHER(),T=l.reduce((t,e)=>t+A(e),0);
  const g={moi:l.filter(e=>e.payer!=="commun"&&e.payer!==ot),commun:l.filter(e=>e.payer==="commun"),autre:l.filter(e=>e.payer===ot)},S_=x=>x.reduce((t,e)=>t+A(e),0);
  const shO=me==="quentin"?1-sq:sq,owe=S_(g.autre)+S_(g.commun)*shO,on=PAYERS[ot]||"l'autre",dkey=t=>"cb:"+k+":"+t,line=(t,x,c,op)=>x.length?`<details class="pdet" ${(op&&openOnce(dkey(t)),dk(dkey(t)))}><summary class="catbar"><span>${t}</span><span class="amt small">${eur(S_(x))}${c?` <span class="muted">${c}</span>`:""}</span></summary><div class="rows small" style="margin:6px 0">${x.sort((p,q)=>p.date<q.date?-1:1).map(e=>`<div style="display:flex;justify-content:space-between;gap:8px"><span>${e.nodetail?esc(e.label):`${e.date.slice(8,10)}/${e.date.slice(5,7)} ${esc((merchant(e.label)||e.label).replace(/^carte\s+/i,""))} <span class="muted">${esc(e.cat||"")}${e.pending?" · en attente":""}</span>`}</span><span style="display:flex;gap:6px;align-items:center;white-space:nowrap;flex:none">${e.nodetail?"":payerSel(e,e.pending?`data-encpay="${esc(e.account+"§"+e.key)}"`:"")}<span class="amt">${eur(A(e))}</span></span></div>`).join("")}</div></details>`:"";
  return `<div class="card" style="margin:0 0 10px;padding:12px 14px;box-shadow:none"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Achats de ${MN[+k.slice(5)-1].toLowerCase()}</b><span class="small muted">${st}${k===CUR?"":`, en ${MN[+shiftM(k,1).slice(5)-1].toLowerCase()}`}</span></div>
    <div style="font-size:26px;font-weight:700;margin:4px 0" class="amt">${eur(T)}</div>
    ${!g.commun.length&&!g.autre.length?`<div class="small muted" style="margin:2px 0 6px">Tout est compté pour toi. Choisis <b>Juliette</b> ou <b>Commun</b> sur les achats qui ne sont pas à toi :</div>`:""}
    ${line("À toi",g.moi,"",k===CUR)}${line("Communs",g.commun,`ta part ${eur(S_(g.commun)*(1-shO),0)}`)}${g.autre.length?line(`Pour ${on}`,g.autre):`<div class="small" style="padding:8px 0;border-top:1px solid var(--line,rgba(127,127,127,.15))"><b>Pour ${esc(on)}</b> <span class="muted">· aucun achat pour l'instant. Choisis « ${esc(on)} » dans le menu d'un achat.</span></div>`}
    ${owe>=1?`<details class="pdet" ${dk("cb:"+k+":owe")} style="margin-top:6px"><summary class="small">→ <b>${esc(on)} te doit ${eur(owe)}</b>${g.commun.length?` (ses achats + sa part des communs)`:""} <span style="color:var(--accent)">· voir le détail</span></summary>
      <div class="rows small" style="margin:6px 0">${[...g.autre.map(e=>[e,A(e),"à elle"]),...g.commun.map(e=>[e,A(e)*shO,`moitié de ${eur(A(e))}`])].sort((x,y)=>x[0].date<y[0].date?-1:1).map(([e,v,why])=>`<div style="display:flex;justify-content:space-between;gap:8px"><span>${e.date.slice(8,10)}/${e.date.slice(5,7)} ${esc((merchant(e.label)||e.label).replace(/^carte\s+/i,""))} <span class="muted">· ${why}</span></span><span style="display:flex;gap:6px;align-items:center;white-space:nowrap;flex:none">${payerSel(e,e.pending?`data-encpay="${esc(e.account+"§"+e.key)}"`:"")}<span class="amt">${eur(v)}</span></span></div>`).join("")}
      <div style="display:flex;justify-content:space-between;border-top:1px solid var(--line,rgba(127,127,127,.15));padding-top:4px"><b>Total</b><b class="amt">${eur(owe)}</b></div></div></details>
      ${(()=>{if(!acc)return "";const bal=acc.balance!=null?+acc.balance:null,dm=MN[+shiftM(k,1).slice(5)-1].toLowerCase(),need=bal==null?T:Math.max(0,T-bal),me2=Math.max(0,need-owe);
        // combien mettre sur le compte avant le prélèvement : le total, moins ce qui y est déjà, partagé entre Juliette et toi
        return `<div class="rows small" style="margin-top:8px;padding:10px 12px;border-radius:14px;background:var(--soft,rgba(127,127,127,.08))">
          <div style="font-weight:700;margin-bottom:2px">Pour le prélèvement de ${dm}</div>
          <div class="row"><span class="muted">Total des achats</span><span class="amt">${eur(T)}</span></div>
          ${bal!=null?`<div class="row"><span class="muted">Déjà sur le compte</span><span class="amt">${eur(bal)}</span></div>`:""}
          <div class="row"><b>À mettre sur le compte</b><b class="amt">${eur(need)}</b></div>
          <div class="row"><span class="muted">· versé par ${esc(on)}</span><span class="amt">${eur(Math.min(owe,need))}</span></div>
          <div class="row"><span class="muted">· à virer par toi</span><span class="amt">${eur(me2)}</span></div>
          ${k===CUR?`<div class="muted" style="margin-top:2px">Montant à ce jour : les achats jusqu'à la fin du mois s'y ajoutent.</div>`:""}</div>`})()}
      <div class="small" style="margin-top:4px">Demande-le avant le prélèvement.
      <button class="btn small" style="margin-top:6px" data-copyowe="${(window.BF_owe=window.BF_owe||{},BF_owe[k]=oweText(on,k,g,shO,owe),k)}">Copier le détail pour ${esc(on)}</button></div>`:""}</div>`}
// détail à envoyer à l'autre (Messages…) : ses achats sur la carte et sa part des achats communs
function oweText(on,k,g,shO,owe){const L=e=>`${e.date.slice(8,10)}/${e.date.slice(5,7)} ${(merchant(e.label)||e.label).replace(/^carte\s+/i,"")} : ${eur(+e.amount||0)}`;
  return [`Carte, achats de ${mLabel(k).toLowerCase()}`,...(g.autre.length?["","Tes achats :",...g.autre.map(L)]:[]),...(g.commun.length?["",`Achats communs (ta part ${Math.round(shO*100)} %) :`,...g.commun.map(e=>L(e)+` → ${eur((+e.amount||0)*shO)}`)]:[]),"",`Total à me rembourser : ${eur(owe)}`].join("\n")}
// analyse des achats faits avec une carte à débit différé (Ultim…) : où part l'argent qui sera prélevé le mois prochain
function vCarte(){const cards=S.accounts.filter(a=>a.deferredCard&&(!PRIV()||ownerOf(a)===S.me));if(!cards.length)return "";
  const last3=[1,2,3].map(i=>shiftM(CUR,-i)),nm=MN[+CUR.slice(5)-1].toLowerCase(),nx=MN[+shiftM(CUR,1).slice(5)-1].toLowerCase(),sq=S.settings.splitQ??.5;
  return cards.map(a=>{const all=cardOps(a);
    const inM=k=>all.filter(e=>e.date.slice(0,7)===k),A=e=>+e.amount||0,sum=l=>l.reduce((t,e)=>t+A(e),0);
    const cur=inM(CUR),past=last3.map(inM).filter(l=>l.length),avg=past.length?past.reduce((t,l)=>t+sum(l),0)/past.length:0;
    if(!cur.length&&!past.length)return "";
    const day=Math.min(now.getDate(),30),proj=day<28&&cur.length?sum(cur)/day*30:sum(cur);
    const byCat=l=>l.reduce((m,e)=>{const c=e.cat||"Autres";m[c]=(m[c]||0)+A(e);return m},{});
    const pc={};past.forEach(l=>Object.entries(byCat(l)).forEach(([c,v])=>pc[c]=(pc[c]||0)+v/past.length));
    const cc=byCat(cur),cats=[...new Set([...Object.keys(pc),...Object.keys(cc)])].map(c=>[c,pc[c]||0,cc[c]||0]).sort((x,y)=>y[1]-x[1]||y[2]-x[2]),top=cats[0]?Math.max(cats[0][1],...cats.map(x=>x[2])):1;
    const hist=[...past.flat(),...cur],mer={};hist.filter(e=>!e.nodetail).forEach(e=>{const m=(merchant(e.label)||"?").replace(/^carte\s+/i,"");(mer[m]=mer[m]||{n:0,v:0}).n++;mer[m].v+=A(e)});
    const tops=Object.entries(mer).sort((x,y)=>y[1].v-x[1].v).slice(0,5),nb=Math.max(1,past.length+(cur.length?1:0));
    const small=hist.filter(e=>A(e)<=15),smallM=sum(small)/nb;
    const who={moi:0,commun:0,autre:0};past.flat().forEach(e=>{who[e.payer==="commun"?"commun":e.payer===OTHER()?"autre":"moi"]+=A(e)/(past.length||1)});
    const over=cats.filter(([,p,c])=>p>=30&&c>p*1.15).slice(0,3);
    const inst=hist.filter(e=>e.credit||BNPL_IMP.test(norm(e.label||""))),instM=sum(inst)/nb;
    const tips=[];
    if(over.length)tips.push(`En ${nm}, ${over.map(([c,p,x])=>`<b>${esc(c)}</b> ${eur(x,0)} (au lieu de ${eur(p,0)} d'habitude)`).join(", ")} : c'est déjà plus que la moyenne.`);
    if(smallM>=40)tips.push(`Les petits achats de 15 € ou moins font environ <b>${eur(smallM,0)} par mois</b> (${Math.round(small.length/nb)} achats). C'est souvent là qu'on gagne le plus sans s'en rendre compte.`);
    if(instM>=20)tips.push(`Environ <b>${eur(instM,0)} par mois</b> de paiements en plusieurs fois passent sur cette carte. Ils sont prélevés en différé, donc on les oublie facilement.`);
    if(who.commun>=30||who.autre>=30)tips.push(`Sur cette carte, il y a en moyenne ${eur(who.moi,0)} d'achats à toi${who.commun>=1?`, ${eur(who.commun,0)} de communs (dont ta part, ${eur(who.commun*sq,0)})`:""}${who.autre>=1&&seeW(OTHER()==="juliette"?"j":"q")?`, ${eur(who.autre,0)} pour ${OTHER()==="juliette"?"Juliette":"Quentin"}`:""}. Le compte joint doit te rembourser les communs avant le prélèvement.`);
    tips.push(`Tout ce que tu paies avec cette carte en ${nm} sort de ton compte en ${nx}. Avant un achat, demande-toi si tu le paierais avec ta carte immédiate.`);
    return `<div class="card"><h2>Carte ${esc(a.name.replace(/^.*carte\s*/i,"").replace(/\s*\(.*\)/,""))} : tes achats</h2>
    <p class="small muted" style="margin:6px 0 10px">Débit différé : les achats de ${nm} seront prélevés en ${nx}.</p>
    ${[[shiftM(CUR,-1),cardPending(a).prev>=1?"à prélever":"déjà prélevé"],[CUR,"en cours"]].map(([k,st])=>splitBox(inM(k),k,st,sq,a)).join("")}
    <div class="kpis" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
      <div><div class="small muted">${MN[+CUR.slice(5)-1]} jusqu'ici</div><b class="amt">${eur(sum(cur),0)}</b>${proj>sum(cur)+5?`<div class="small muted">vers ${eur(proj,0)} fin du mois</div>`:""}</div>
      <div><div class="small muted">Moyenne par mois</div><b class="amt">${eur(avg,0)}</b>${past.length?`<div class="small muted">sur ${past.length} mois</div>`:""}</div></div>
    <div class="catbars">${cats.slice(0,7).map(([c,p,x])=>`<div class="catbar"><span>${esc(c)}</span><span class="amt small">${eur(x,0)} <span class="muted">· moy. ${eur(p,0)}</span></span><div class="bar"><i style="width:${Math.min(100,x/top*100)}%;background:${p>=30&&x>p*1.15?"var(--bad)":"var(--accent)"}"></i></div></div>`).join("")}</div>
    ${tops.length?`<div class="small" style="margin-top:10px"><b>Où tu dépenses le plus</b> (${nb} mois) : ${tops.map(([m,o])=>`${esc(m)} ${eur(o.v,0)} (${o.n}×)`).join(", ")}.</div>`:""}
    <div class="rows small" style="gap:8px;margin-top:10px">${tips.map(t=>`<div>• ${t}</div>`).join("")}</div></div>`}).join("")}
function vDiffere(){const src=deferredSources();if(!src.length)return "";
  const me=S.me||"quentin",live=src.filter(x=>!x.until),mine=live.reduce((s,x)=>s+(me==="quentin"?x.q:x.j),0),theirs=live.reduce((s,x)=>s+(me==="quentin"?x.j:x.q),0);
  const tot=Math.ceil(mine/10)*10,tot2=Math.ceil(theirs/10)*10,who=PAYERS[OTHER()],
    det=x=>[x.courses>=1?`${eur(x.courses,0)} de courses`:"",x.commun-x.courses>=1?`${eur(x.commun-Math.min(x.courses,x.commun),0)} d'autres dépenses communes`:"",x.moi>=1?`${eur(x.moi,0)} à toi`:"",x.autre>=1?`${eur(x.autre,0)} de ${who}`:""].filter(Boolean).join(", "), gid="sortie-differe-"+(S.me||"quentin"), g=S.goals.find(x=>x.id===gid);
  const subs=S.recurring.filter(r=>r.active&&!finished(r)&&src.some(x=>x.k==="acc"&&x.id===r.account));
  const amexRec=S.recurring.filter(r=>r.active&&isAmex(norm(r.name)));
  const nx=m=>MN[+shiftM(m,1).slice(5)-1].toLowerCase();
  return `<div class="card"><h2>Arrêter le débit différé</h2>
    <p class="small muted" style="margin:6px 0 10px">Le mois où tu passes tes achats sur tes comptes à débit immédiat, tu paies deux fois : les achats du mois d'avant, prélevés en différé, et ceux du mois en cours. Il faut le prévoir pour ne pas finir à découvert. Tu peux garder les cartes pour les voyages et les locations de voiture.</p>
    <div class="rows small">${src.map(x=>`<div class="row"><span><b>${esc(x.name)}</b><div class="muted">${x.until?`plus utilisée au quotidien depuis ${MN[+x.until.slice(5)-1].toLowerCase()} : dernier gros prélèvement début ${nx(x.until)}, ensuite seulement tes utilisations ponctuelles`:`environ ${eur(x.avg,0)} d'achats par mois${det(x)?` : ${det(x)}`:""}`}</div></span>
      ${x.until?`<span class="pill good">rangée</span>`:`<button class="btn small" data-defend="${esc(x.id)}">Je ne l'utilise plus</button>`}</div>`).join("")}</div>
    ${tot>0?`<div class="alert" style="--ac:var(--accent);margin-top:12px"><span>Le mois de la bascule : environ <b>${eur(tot,0)}</b> de plus pour toi${tot2>0?`, et <b>${eur(tot2,0)}</b> pour ${who} (sa part des courses et des dépenses communes, et ses propres achats sur ta carte) : préviens-${OTHER()==="juliette"?"la":"le"} pour qu'${OTHER()==="juliette"?"elle":"il"} les mette de côté aussi ou te les rembourse ce mois-là`:" à payer"}. ${g?`Objectif « ${esc(g.name)} » : ${eur(+g.saved||0,0)} mis de côté sur ${eur(+g.target||0,0)}.`:`Mets-les de côté en 3 mois : <b>${eur(Math.ceil(tot/3),0)}</b> par mois. <button class="btn small primary" data-defgoal="${tot}" style="margin-left:4px">Créer l'objectif</button>`}</span></div>`:""}
    ${amexRec.length?`<div class="alert" style="--ac:var(--warn);margin-top:10px"><span>« ${esc(amexRec[0].name)} » est enregistrée comme charge fixe, alors que ce sont les achats du mois d'avant : ils sont désormais comptés dans tes dépenses. <button class="btn small" data-defamexrec="${esc(amexRec[0].id)}" style="margin-left:4px">Retirer la charge</button></span></div>`:""}
    <details class="pdet" style="margin-top:10px"><summary class="small"><b>Les étapes</b></summary><div class="rows small" style="margin-top:6px">
      <div>1. Mets de côté le montant ci-dessus avant de changer quoi que ce soit.</div>
      <div>2. Paie les courses et le quotidien avec les cartes de tes comptes à débit immédiat, et mets l'une d'elles en carte par défaut dans Apple Pay.</div>
      ${subs.length?`<div>3. Déplace ces prélèvements et abonnements sur un compte à débit immédiat : ${subs.map(r=>esc(r.name)).join(", ")}.</div>`:""}
      <div>${subs.length?4:3}. Garde ${src.length>1?"les cartes":"la carte"} pour les voyages et les locations de voiture : la caution est en général seulement bloquée, pas débitée. Chaque utilisation est prélevée le mois suivant, et l'appli l'ajoute alors au Plan toute seule.${src.some(x=>x.k==="amex")?" Pour l'Amex, regarde ce que coûte la cotisation annuelle par rapport à cet usage.":""}</div>
      <div>• Le mois où tu arrêtes, touche « Je ne l'utilise plus » : l'appli prévoit le dernier gros prélèvement différé.</div></div></details></div>`}
function vAnalyse(){
  const scope=PRIV()?S.me:(S.scope||"foyer"), sk=scope==="foyer"?"f":scope==="quentin"?"q":"j";
  const A=analyseData(), sq=A.sq, n=A.n, months=A.months;
  // dépenses variables indispensables, gardées de côté dans le calcul du maximum
  const ESS=["carburant","entretien","transp","sante"];const essR=A.rows.filter(r=>ESS.includes(r.k)&&r.cur.f>0.5);
  S._ess={q:essR.reduce((s,r)=>s+r.cur.q,0),j:essR.reduce((s,r)=>s+r.cur.j,0),list:essR.map(r=>({t:r.t,v:r.cur.f}))};
  const seg=PRIV()?"":`<div class="seg" role="group" aria-label="Périmètre"><button data-scope="foyer" aria-pressed="${scope==="foyer"}">Foyer</button><button data-scope="quentin" aria-pressed="${scope==="quentin"}">Quentin</button><button data-scope="juliette" aria-pressed="${scope==="juliette"}">Juliette</button></div>`;
  const card=A.rows.filter(r=>r.card&&!r.hidden&&r.cur[sk]>0.5).sort((a,b)=>b.cur[sk]-a.cur[sk]);
  const hiddenRows=A.rows.filter(r=>r.hidden);
  const courTot=card.reduce((s,r)=>s+r.cur[sk],0), maxC=card[0]?.cur[sk]||1;
  const VL={dois:["Je dois réduire","bad"],peux:["Je peux réduire","warn"],ess:["Essentiel, à surveiller",""]};
  const cutRows=A.rows.filter(r=>!r.hidden&&r.cur[sk]>0.5);
  const gainTot=cutRows.reduce((s,r)=>s+(r.freed?0:r.gain[sk]),0);
  const freed=cutRows.find(r=>r.freed);
  const fmtD=d=>`${d.slice(8)}/${d.slice(5,7)}`;
  const small=A.ex.filter(e=>(+e.amount||0)<15&&shOf(sk,e.payer,sq)>0), smallT=small.reduce((s,e)=>s+(+e.amount||0)*shOf(sk,e.payer,sq),0)/n;
  const ff=A.P.fastfood.list.filter(e=>shOf(sk,e.payer,sq)>0).length/n;
  const mer={};A.ex.forEach(e=>{const sh=shOf(sk,e.payer,sq);if(!sh)return;const k=merchant(e.label);mer[k]=mer[k]||{t:0,c:0};mer[k].t+=(+e.amount||0)*sh/n;mer[k].c++});
  const top=Object.entries(mer).sort((a,b)=>b[1].t-a[1].t).slice(0,8);
  const cutBlock=v=>{const l=cutRows.filter(r=>r.v===v).sort((a,b)=>(b.gain[sk]||0)-(a.gain[sk]||0)||b.cur[sk]-a.cur[sk]);if(!l.length)return "";
    return `<div class="cutgrp"><div class="label" style="margin:14px 0 6px">${VL[v][0]}</div>${l.map(r=>{const ratio=r.cur.f?r.cur[sk]/r.cur.f:0,tS=r.tgt*ratio;
      return `<div class="cut"><div class="cut-h"><span><b>${esc(r.t)}</b></span><span class="amt">${eur(r.cur[sk],0)}<span class="muted small"> /mois</span>${delBtn(`data-hide="${r.k}"`,"h:"+r.k,"Supprimer l'objectif "+r.t)}</span></div>
        ${r.tip?`<div class="small muted" style="margin-top:2px">${r.tip}</div>`:""}
        <div class="cut-f small">${r.freed?`<span class="muted">Dans 6 mois : ${eur(tS,0)} par mois</span><span style="color:var(--good)"><b>−${eur(r.cur[sk]-tS,0)} prévu</b></span>`:
          `<span class="muted">${r.editable&&sk==="f"?`Objectif <input class="inl tgt" type="number" step="5" inputmode="decimal" data-tgt="${r.k}" value="${Math.round(r.tgt)}" aria-label="Objectif ${esc(r.t)}"> € par mois`:`Objectif ${eur(tS,0)} par mois`}</span>
          ${r.gain[sk]>0.5?`<span style="color:var(--good)"><b>+${eur(r.gain[sk],0)}</b> d'épargne</span>`:r.k==="courses"?`<span style="color:var(--good)">dans le budget</span>`:""}`}</div>
        <div class="cut-x"><details class="cutdet"><summary class="small"><span class="edit">voir le détail</span></summary>${detList(r,sk,sq,n)}</details></div></div>`}).join("")}</div>`};
  return `${vEnv()}${vZero()}${vDiffere()}
  <div class="head"><div class="small muted">${months.length?`Dépenses réelles sur ${n} mois de relevés : ${months.map(m=>mLabel(m).toLowerCase()).join(", ")}`:"Pas encore de mois complet importé"}</div>${seg}</div>
  <div class="kpis">
    <div class="kpi"><span class="label">Dépenses courantes</span><span class="v">${eur(courTot,0)}</span><span class="small muted">par mois, pour info (non déduit)</span></div>
    <div class="kpi"><span class="label">Épargne possible</span><span class="v" style="color:var(--${A.cap[sk]<0?"bad":"good"})">${eur(A.cap[sk],0)}</span><span class="small muted">par mois : revenus moins charges fixes</span></div>
    <div class="kpi"><span class="label">Avec moins d'abonnements</span><span class="v" style="color:var(--good)">${eur(A.capCut[sk],0)}</span><span class="small muted">+${eur(A.capCut[sk]-A.cap[sk],0)} par mois${freed&&freed.gain[sk]>0?`, puis +${eur(freed.gain[sk],0)} à la fin des crédits`:""}</span></div>
    <div class="kpi"><span class="label">Objectifs</span><span class="v">${eur(A.need[sk],0)}</span><span class="small muted">à mettre de côté par mois</span></div>
  </div>
  ${!PRIV()&&sk!=="q"&&!S.expenses.some(e=>e.payer==="juliette")?`<p class="small muted" style="margin:-4px 0 0">Les dépenses perso de Juliette ne sont pas encore importées : pour elle, seule sa part des achats communs est comptée.</p>`:""}
  <button class="btn" data-go="credits" style="justify-self:start">Crédits &amp; paiements en plusieurs fois ›</button>
  ${savingDetail(A,sk,scope)}
  ${goalCard(A,sk)}
  <div class="grid2">
  <div class="card"><h2>Tes dépenses courantes</h2><p class="small muted" style="margin:4px 0 12px">Moyenne par mois${sk==="f"?"":", part de "+PAYERS[scope]}, hors charges fixes. Touche un poste pour voir chaque achat.</p>
    <div class="catbars">${card.map(r=>{const l=r.list.filter(e=>shOf(sk,e.payer,sq)>0).sort((a,b)=>b.date.localeCompare(a.date));
      const extra=r.k==="carburant"&&l.length?` · ${(l.length/n).toFixed(1).replace(".",",")} pleins par mois, ${eur(l.reduce((s,e)=>s+(+e.amount||0),0)/l.length,0)} en moyenne`:r.k==="fastfood"?` · ${(l.length/n).toFixed(1).replace(".",",")} fois par mois`:r.k==="courses"?` · budget ${eur((+(S.settings.budgets?.Courses||600))*shOf(sk,"commun",sq),0)}`:"";
      return `<details class="pdet"><summary class="catbar"><span>${esc(r.t)}${r.v==="dois"?` <span class="pill bad" style="font-size:11px">à réduire</span>`:""}</span><span class="amt small">${eur(r.cur[sk],0)} <span class="muted">· ${courTot?Math.round(r.cur[sk]/courTot*100):0} %</span></span><div class="bar"><i style="width:${r.cur[sk]/maxC*100}%;background:var(--${r.v==="dois"?"bad":r.v==="peux"?"warn":"accent"})"></i></div></summary>
        <div class="small muted" style="margin:6px 0 4px">${r.count} achat${r.count>1?"s":""} sur ${n} mois${extra}</div>
        <div class="rows small">${l.map(e=>`<div class="row"><span><span class="num muted">${fmtD(e.date)}</span> ${esc(e.label)}${e.payer==="commun"&&sk==="f"?` <span class="muted">· commun</span>`:""}</span><span class="amt">${eur((+e.amount||0)*shOf(sk,e.payer,sq))}</span></div>`).join("")}</div></details>`}).join("")||`<div class="empty">Importe tes relevés (Plus › Importer) pour voir le détail.</div>`}</div></div>
  <div class="card"><h2>Habitudes</h2>
    <div class="alerts" style="margin-top:12px">
      ${detAlert("an:small:"+sk,"warn",`<b>Petits achats de moins de 15 €</b> : ${(small.length/n).toFixed(0)} par mois pour ${eur(smallT,0)}. Pris un par un ils ne se voient pas, mais ça fait ${eur(smallT*12,0)} par an.`,opRows(expOps(small,e=>shOf(sk,e.payer,sq))))}
      ${ff>=1?detAlert("an:ff:"+sk,"bad",`<b>Fast-food et livraison</b> : ${ff.toFixed(1).replace(".",",")} fois par mois, ${eur(A.P.fastfood.cur[sk],0)}.`,opRows(expOps(A.P.fastfood.list.filter(e=>shOf(sk,e.payer,sq)>0),e=>shOf(sk,e.payer,sq)))):""}
      ${A.P.carburant.cur[sk]>0?detAlert("an:fuel:"+sk,"accent",`<b>Carburant</b> : ${eur(A.P.carburant.cur[sk],0)} par mois, ${(A.P.carburant.list.length/A.n).toFixed(1).replace(".",",")} pleins par mois.`,opRows(expOps(A.P.carburant.list.filter(e=>shOf(sk,e.payer,sq)>0),e=>shOf(sk,e.payer,sq)))):""}
    </div>
    <div class="label" style="margin:16px 0 6px">Là où tu dépenses le plus</div>
    <div class="catbars">${top.map(([k,v])=>`<details class="pdet" ${dk("mer:"+sk+":"+k)}><summary class="row small" style="display:flex;justify-content:space-between;gap:8px;padding:8px 0"><span>${esc(k)} <span class="muted">· ${v.c} fois</span></span><span class="amt">${eur(v.t,0)}<span class="muted"> /mois</span></span></summary>${opRows(expOps(A.ex.filter(e=>shOf(sk,e.payer,sq)>0&&merchant(e.label)===k),e=>shOf(sk,e.payer,sq)))}</details>`).join("")}</div></div>
  </div>
  <div class="card"><div class="head"><h2>Où réduire</h2><span class="pill good">+${eur(gainTot,0)} par mois</span></div>
    <p class="small muted" style="margin:6px 0 0">Classé par priorité. ${sk==="f"?"Chaque objectif se modifie.":"Les objectifs se règlent dans la vue Foyer."} En tout, ${eur(gainTot,0)} par mois, soit ${eur(gainTot*12,0)} par an. Seules les économies sur les charges fixes (abonnements, frais) entrent dans l'épargne possible ; le reste, c'est de l'argent en plus qui reste sur le compte en fin de mois.</p>
    ${cutBlock("dois")}${cutBlock("peux")}${cutBlock("ess")}
</div>
  ${months.length?vAnalyseDetail(scope,months):""}`;
}
// liste détaillée d'un poste : chaque achat (moyenne sur la période) ou chaque charge fixe
function detList(r,sk,sq,n){const l=(r.list||[]).filter(e=>shOf(sk,e.payer,sq)>0);if(!l.length)return `<div class="small muted" style="margin-top:6px">Rien à détailler.</div>`;
  const sorted=l.slice().sort((a,b)=>a.rec?(b.amount-a.amount):String(b.date).localeCompare(String(a.date)));
  return `<div class="rows small" style="margin-top:6px">${sorted.map(e=>`<div class="row"><span>${e.date?`<span class="num muted">${e.date.slice(8)}/${e.date.slice(5,7)}</span> `:""}${esc(e.label)}${e.payer==="commun"&&sk!=="f"?` <span class="muted">· ta moitié</span>`:e.payer==="commun"?` <span class="muted">· commun</span>`:e.payer==="juliette"&&sk==="f"?` <span class="muted">· Juliette</span>`:""}</span><span class="amt">${eur((+e.amount||0)*shOf(sk,e.payer,sq))}${e.rec?`<span class="muted"> /mois</span>`:""}</span></div>`).join("")}
    ${r.card?`<div class="row muted"><span>Total sur ${n} mois, soit ${eur(r.cur[sk],0)} par mois</span><span class="amt">${eur(l.reduce((s,e)=>s+(+e.amount||0)*shOf(sk,e.payer,sq),0))}</span></div>`:""}</div>`}
function savingDetail(A,sk,scope){
  const d=A.det[sk], cols=sk==="f"?[["q","Quentin"],["j","Juliette"]]:[[sk,PAYERS[scope]]];
  const sq=A.sq, card=A.rows.filter(r=>r.card&&r.k!=="courses"&&r.cur[sk]>0.5).sort((a,b)=>b.cur[sk]-a.cur[sk]);
  const line=(lbl,f,o={})=>`<tr${o.cls?` class="${o.cls}"`:""}><td>${lbl}</td>${cols.map(([w])=>{const v=f(w);return `<td class="amt"${o.color?` style="color:var(--${v<0?"bad":"good"})"`:""}>${o.b?"<b>":""}${o.sign&&v>0.004?o.sign:""}${eur(v,0)}${o.b?"</b>":""}</td>`}).join("")}</tr>`;
  const op=S.calcOpen||{};
  // mois affiché : choisi avec les flèches, du mois en cours de paie à +11 mois
  const ci=Math.max(0,Math.min(11,S.calcIdx||0)), K=shiftM(A.bm,ci);
  const detAt=W=>{let com=0,per=0,bud=0;S.recurring.filter(r=>r.active).forEach(r=>{const v=amtFor(r,K);if(!v)return;const s2=shOf(W,r.payer,sq);if(!s2)return;if(r.payer==="commun"){com+=v*s2;if(r.budget)bud+=v*s2}else per+=v*s2});
    const rev=revFor(K,W),cap=rev-com-per,gains=A.det[W].gains;return{rev,com,per,bud,gains,cap,capCut:cap+gains,need:goalsFor(K,W)}};
  const D={q:detAt("q"),j:detAt("j")};D.f={};for(const k of Object.keys(D.q))D.f[k]=D.q[k]+D.j[k];
  // dépenses du quotidien : moyenne des relevés (hors charges fixes), courses comptées seulement au-delà du budget
  const vRows=A.rows.filter(r=>r.card&&r.k!=="courses"&&r.cur.f>0.5).sort((a,b)=>b.cur.f-a.cur.f), cR=A.rows.find(r=>r.k==="courses");
  const over=w=>cR?Math.max(0,cR.cur[w]-D[w].bud):0;
  const V={q:0,j:0};for(const w of["q","j"])V[w]=vRows.reduce((s,r)=>s+r.cur[w],0)+over(w);V.f=V.q+V.j;
  const hasV=A.ex.length>0;
  const varSubs=()=>vRows.filter(r=>cols.some(([w])=>r.cur[w]>0.5)).map(r=>line(`<span class="small">${esc(r.t)}</span>`,w=>r.cur[w]>0.004?-r.cur[w]:0,{cls:"sub"})).join("")
    +(cols.some(([w])=>over(w)>0.5)?line(`<span class="small">Courses au-delà du budget</span>`,w=>over(w)>0.004?-over(w):0,{cls:"sub"}):"");
  // une ligne par charge fixe du mois, avec la part de chacun
  const subs=kind=>S.recurring.filter(r=>r.active&&amtFor(r,K)>0&&(kind==="commun"?r.payer==="commun":r.payer!=="commun")&&cols.some(([w])=>shOf(w,r.payer,sq)>0))
    .sort((a,b)=>(kind==="perso"?a.payer.localeCompare(b.payer):0)||amtFor(b,K)-amtFor(a,K))
    .map(r=>line(`<span class="small">${esc(r.name)}</span>${kind==="perso"&&sk==="f"?` <span class="small muted">· ${PAYERS[r.payer]}</span>`:""}${r.until===K?` <span class="pill" style="font-size:10px">dernier mois</span>`:""}`,w=>{const v=amtFor(r,K)*shOf(w,r.payer,sq);return v?-v:0},{cls:"sub"})).join("");
  // ce qui change par rapport au mois précédent
  const P=shiftM(K,-1);const ended=ci?S.recurring.filter(r=>r.active&&amtFor(r,P)>0&&!amtFor(r,K)&&cols.some(([w])=>shOf(w,r.payer,sq)>0)):[];
  const started=ci?S.recurring.filter(r=>r.active&&!amtFor(r,P)&&amtFor(r,K)>0&&cols.some(([w])=>shOf(w,r.payer,sq)>0)):[];
  let cum=0,cumC=0;const pr=A.proj.map(o=>{cum+=o[sk];cumC+=o[sk+"c"];return{...o,cum,cumC}});
  const sum12=w=>A.proj.reduce((a,o)=>[a[0]+o[w],a[1]+o[w+"c"]],[0,0]);
  const bw=sk==="f"?["q","j"]:[sk], maxP=Math.max(1,...pr.flatMap(o=>bw.map(w=>Math.max(o[w+"c"],0))));
  const bars=w=>`${sk==="f"?`<div class="small" style="margin:12px 0 4px;font-weight:700;color:var(--${w})">${PAYERS[w==="q"?"quentin":"juliette"]}</div>`:""}<div class="projbars">${pr.map((o,i)=>`<div class="pb${i===ci?" on":""}" data-cmi="${i}" role="button" tabindex="0" aria-label="Voir ${mLabel(o.k)}"><div class="pb-bars"><i class="pb-c" style="height:${Math.max(0,o[w+"c"])/maxP*100}%"></i><i class="pb-a" style="height:${Math.max(0,o[w])/maxP*100}%"></i></div><span class="pb-v num">${Math.round(o[w+"c"])}</span><span class="pb-m">${SH[+o.k.slice(5)-1].replace(".","")}</span></div>`).join("")}</div>`;
  return `<div class="card"><div class="head"><h2>Le calcul, en détail</h2>
      <div class="monthnav" role="group" aria-label="Mois du calcul" style="padding:2px"><button data-cm="-1" ${ci?"":"disabled"} aria-label="Mois précédent">‹</button><span class="num" style="min-width:120px;text-align:center">${mLabel(K)}</span><button data-cm="1" ${ci<11?"":"disabled"} aria-label="Mois suivant">›</button></div></div>
    ${ended.length||started.length?`<div class="small" style="margin-top:8px">${ended.length?`<span style="color:var(--good)">Terminé depuis ${mLabel(P).toLowerCase()} : ${ended.map(r=>`${esc(r.name)} (${eur(amtFor(r,P))})`).join(", ")}.</span> `:""}${started.length?`<span style="color:var(--bad)">Nouveau : ${started.map(r=>`${esc(r.name)} (${eur(amtFor(r,K))})`).join(", ")}.</span>`:""}</div>`:""}
    <p class="small muted" style="margin:6px 0 10px">Touche « Charges communes » ou « Charges perso » pour voir chaque ligne. Revenus prévus moins les charges fixes du prévisionnel, budget courses de ${eur(+(S.settings.budgets?.Courses||600),0)} compris. Les dépenses variables (carburant, restos, shopping…) ne sont pas retirées de l'épargne possible. L'épargne réaliste, elle, retire aussi ce que vous dépensez en moyenne au quotidien d'après vos relevés (courses comptées seulement au-delà du budget).</p>
    <div class="tablebox"><table class="calc">
      <thead><tr><th></th>${cols.map(([,l])=>`<th class="r">${l}</th>`).join("")}</tr></thead><tbody>
      ${line("Revenus",w=>D[w].rev,{b:1})}
      ${line(`<button class="tog" data-calc="com" aria-expanded="${!!op.com}">${op.com?"▾":"▸"} Charges communes</button> <span class="small muted">(part ${Math.round(sq*100)} / ${100-Math.round(sq*100)})</span>`,w=>-D[w].com)}
      ${op.com?subs("commun"):line(`<span class="small muted">dont budget courses</span>`,w=>-D[w].bud,{cls:"sub"})}
      ${line(`<button class="tog" data-calc="per" aria-expanded="${!!op.per}">${op.per?"▾":"▸"} Charges perso</button>`,w=>-D[w].per)}
      ${op.per?subs("perso"):""}
      ${line("Épargne possible",w=>D[w].cap,{b:1,color:1})}
      ${hasV?line(`<button class="tog" data-calc="var" aria-expanded="${!!op.var}">${op.var?"▾":"▸"} Dépenses du quotidien</button> <span class="small muted">(moyenne de ${A.n} mois)</span>`,w=>-V[w])+(op.var?varSubs():"")
        +line("Épargne réaliste",w=>D[w].cap-V[w],{b:1,color:1}):`<tr class="sub"><td colspan="${cols.length+1}"><span class="small muted">Épargne réaliste : importe tes relevés pour qu'elle soit calculée.</span></td></tr>`}
      ${line(`Économies sur les charges fixes <span class="small muted">(abonnements, frais)</span>`,w=>D[w].gains,{sign:"+"})}
      ${line("Avec ces économies",w=>D[w].capCut,{b:1,color:1})}
      ${(S.goals||[]).length?line("Objectifs d'épargne",w=>-D[w].need)+line("Reste libre",w=>D[w].capCut-D[w].need,{b:1,color:1}):""}
      </tbody></table></div>
    <div class="label" style="margin:18px 0 8px">Sur les 12 prochains mois</div>
    <p class="small muted" style="margin:0 0 10px">Touche un mois pour voir son calcul en détail au-dessus. La marge grandit d'elle-même quand un crédit ou un paiement en plusieurs fois se termine. Foncé : charges actuelles ; clair : avec les économies sur les abonnements et frais.</p>
    ${bw.map(bars).join("")}
    ${sk==="f"?`<div class="tablebox" style="margin-top:12px"><table class="calc"><thead><tr><th></th>${cols.map(([,l])=>`<th class="r">${l}</th>`).join("")}</tr></thead><tbody>
      <tr><td>Épargne possible sur 12 mois</td>${cols.map(([w])=>`<td class="amt"><b>${eur(sum12(w)[0],0)}</b></td>`).join("")}</tr>
      <tr><td>Avec les économies sur les charges fixes</td>${cols.map(([w])=>`<td class="amt" style="color:var(--good)"><b>${eur(sum12(w)[1],0)}</b></td>`).join("")}</tr>
      ${hasV?`<tr><td>Épargne réaliste sur 12 mois</td>${cols.map(([w])=>`<td class="amt"><b>${eur(sum12(w)[0]-12*V[w],0)}</b></td>`).join("")}</tr>`:""}</tbody></table></div>`:
    `<div class="rows small" style="margin-top:12px">
      <div class="row"><span>Épargne possible sur 12 mois</span><span class="amt"><b>${eur(cum,0)}</b></span></div>
      <div class="row"><span>Avec les économies sur les charges fixes</span><span class="amt" style="color:var(--good)"><b>${eur(cumC,0)}</b></span></div>
      ${hasV?`<div class="row"><span>Épargne réaliste sur 12 mois</span><span class="amt"><b>${eur(cum-12*V[sk],0)}</b></span></div>`:""}
    </div>`}</div>`;
}
/* ---------- paiements en plusieurs fois et crédits ---------- */
// un paiement fractionné vu dans les relevés est considéré comme terminé quand :
// toutes ses échéances sont passées (4 pour un 4x, 3 pour un 3x…), ou il n'est pas revenu le mois suivant (plus de 25 jours sans prélèvement) alors que des relevés plus récents du même compte sont importés
// échéances vues pas prévues, par organisme et montant ; un 1er paiement un peu différent (Amazon 4x : 37,98 puis 34,57) rejoint la suite
// « déjà N payés, il en reste X, dernier en … »
function crLeftTxt(first,tot,last){if(!first||!(tot>0))return "Indique le nombre de fois en tout : l'app calcule ce qu'il reste à partir du 1er prélèvement.";
  const paid=Math.max(0,Math.min(tot,monthsBetween(first,last)+1)),left=tot-paid,end=shiftM(first,tot-1);
  return left>0?`${paid} déjà payé${paid>1?"s":""} : il en reste <b>${left}</b>, le dernier en ${mLabel(end).toLowerCase()}.`:`Les ${tot} sont déjà payés : c'est terminé.`}
function crGroups(list){const um={};list.forEach(e=>{const k=crKey(e);(um[k]=um[k]||{k,m:merchant(e.label),list:[],t:0}).list.push(e);um[k].t+=+e.amount||0});
  const gs=Object.values(um),first=g=>g.list.reduce((m,e)=>e.date<m.date?e:m,g.list[0]);
  for(const a of gs.filter(g=>g.list.length===1)){const e=a.list[0];
    const b=gs.find(b=>b!==a&&!b.gone&&b.m===a.m&&e.account===first(b).account&&(d=>d>=24&&d<=36)((new Date(first(b).date)-new Date(e.date))/864e5)&&Math.abs(+first(b).amount-+e.amount)<=+first(b).amount*.2);
    if(b){b.list.push(e);b.t+=+e.amount||0;a.gone=true;delete um[a.k]}}
  for(const g of Object.values(um)){g.list.sort((x,y)=>x.date.localeCompare(y.date));g.first=g.list[0];g.last=g.list[g.list.length-1];
    // nombre d'échéances en tout : écrit dans le libellé (4X, 10X…), 4 pour PayPal, Klarna, Amazon 4x…
    const lb=norm(g.list.map(e=>e.label).join(" "));g.nb=+((lb.match(/\b(\d+) ?(?:x|fois)\b/)||[])[1]||(/paypal|klarna|scalapay|oney|floa|alma/.test(lb)?4:0))||null;
    // les prélèvements mensuels déjà passés, du premier vu au dernier
    g.paid=monthsBetween(g.first.date.slice(0,7),g.last.date.slice(0,7))+1;
    const old=(S.expRaw||[]).filter(e=>e.account===g.first.account&&e.date).reduce((m,e)=>e.date<m?e.date:m,"9999");
    g.histStart=old;g.maybeEarlier=(new Date(g.first.date)-new Date(old))/864e5<35}
  return um}
const crKey=e=>merchant(e.label).replace(/ Paiement$/,"")+" "+eur(Math.round(+e.amount),0);
let ending=false;
// anciens prélèvements American Express rangés en « crédit » : ce sont les achats du mois d'avant
const amexFixed=new Set();
// charge « pas encore vue » alors que le prélèvement est bien arrivé sous un autre libellé (« PREDICA » pour « Prévoyance Predica »,
// « DGFIP » pour « Impôt ») : si une seule opération du bon montant, vers la bonne date, porte un mot propre à la charge, on la valide
const GENERIC_W=new Set(["prevoyance","assurance","abonnement","mensualite","credit","paiement","facture","electricite","telephone","internet","mutuelle","banque","compte","loyer","charges","cotisation","forfait","mobile","habitation","credits"]);
const W_ALIAS={impot:"dgfip|finances publiques|impot|tresor public",impots:"dgfip|finances publiques|impot|tresor public",eau:"eau|suez|veolia|saur",electricite:"edf|engie|totalenergies|electricite"};
const chargeWords=r=>{const w=norm(r.name).split(/\s+/);return w.filter(x=>W_ALIAS[x]||(x.length>=5&&!GENERIC_W.has(x)))};
const wordHit=(r,label)=>{const n=norm(label);return chargeWords(r).some(x=>new RegExp("\\b("+(W_ALIAS[x]||x)+")").test(n))};
const autoSeenDone=new Set();let autoSeenBusy=false;
async function autoSeenLate(){if(!S.db||autoSeenBusy||!S.monthsLoaded)return;autoSeenBusy=true;
  try{for(const k of[shiftM(CUR,-1),CUR])for(const r of S.recurring){const c=chargeStatus(r,k);if(!c||c.st==="ok"||c.st==="diff"||!r.day)continue;
    const cs=lateCands(r,k).filter(e=>e.month===k||String(e.date).slice(0,7)===k).filter(e=>wordHit(r,e.label));if(cs.length!==1)continue;const e=cs[0];
    const key=k+"/"+r.id+"/"+e.id;if(autoSeenDone.has(key))continue;autoSeenDone.add(key);
    if(Object.entries(paidIn(k)).some(([id,p])=>id!==r.id&&p&&p.d===e.date&&Math.abs(p.a-e.amount)<0.005))continue;
    const ow=r.payer&&r.payer!=="commun"?{o:r.payer}:{},mk=mKey(e.label).replace(/^((prlv|prelevement|sepa|europeen|ech|echeance)\s+)+/,"");
    await S.db.doc("months/"+k)[S.months[k]?"update":"set"]({...(S.months[k]?{}:{label:mLabel(k)}),paid:{[r.id]:{d:e.date,a:+e.amount,acc:e.account||r.account,...ow}}});
    await S.db.doc("recurring/"+r.id).update({...(mk.length>=3&&!(r.match||[]).includes(mk)?{match:[...(r.match||[]),mk]}:{}),...(e.account&&e.account!==r.account?{account:e.account}:{})});
    await S.db.doc("expenses/"+e.id).delete();toast(`${r.name} : prélèvement du ${dmy(e.date)} reconnu`)}}catch(_){}
  autoSeenBusy=false}
// solde envoyé par la banque à une date passée (solde de clôture) : on y ajoute les opérations passées depuis
function balAfter(b,ops,acc){if(!b)return null;if(acc&&acc.deferredCard)return{v:b.v,date:b.date};
  const later=(ops||[]).filter(o=>o.date&&o.date>b.date);if(!later.length)return{v:b.v,date:b.date};
  return{v:Math.round((b.v+later.reduce((s,o)=>s+(+o.amount||0),0))*100)/100,date:later.reduce((m,o)=>o.date>m?o.date:m,b.date)}}
// demandé une fois : l'enveloppe « Logement » (achats pour la maison) n'est plus voulue ; le loyer et les charges fixes ne sont pas touchés
let dropLogDone=false;async function dropLogementEnv(){if(dropLogDone||!S.db||!S.loadedOnce||(S.settings||{}).dropLogEnv2)return;dropLogDone=true;
  const l=S.recurring.filter(r=>r.budget&&(norm(r.cat||"")==="logement"||norm(r.name||"")==="logement"));
  // si la suppression est refusée (enveloppe privée de l'autre…), on la met de côté (inactive) : elle n'apparaît plus
  for(const r of l){try{await S.db.doc("recurring/"+r.id).delete()}catch(_){try{await S.db.doc("recurring/"+r.id).update({active:false})}catch(e){S.lastErr=String(e&&e.message||e)}}}
  try{await S.db.doc("settings/main").update({dropLogEnv2:true})}catch(_){}
  if(l.length)toast(S.recurring.some(r=>l.includes(r)&&r.active)?"Enveloppe Logement : suppression impossible ("+(S.lastErr||"refusée")+")":"Enveloppe Logement supprimée")}
async function fixAmex(){if(!S.db)return;
  for(const e of (S.expRaw||[]).filter(e=>!e.amex&&e.date&&!amexFixed.has(e.id)&&isAmex(norm(e.label||"")))){amexFixed.add(e.id);const pk=shiftM(e.date.slice(0,7),-1);
    try{await S.db.doc("expenses/"+e.id).update({amex:true,credit:false,internal:false,coveredBy:null,planned:false,cat:"Autres",month:pk,label:`Carte Amex (achats de ${mLabel(pk).toLowerCase()})`})}catch(_){}}
  for(const e of (S.expRaw||[]).filter(e=>!e.credit&&!e.amex&&e.date&&!amexFixed.has(e.id)&&LENDERS.test(norm(e.label||""))&&!matchRecurring(e.label))){amexFixed.add(e.id);
    try{await S.db.doc("expenses/"+e.id).update({credit:true,internal:true,planned:false,coveredBy:"Paiement en plusieurs fois",cat:"Crédits & dettes"})}catch(_){}}
  // virement entre ses propres comptes pris pour une échéance de prêt ; « repayment » Revolut pris pour une dépense
  for(const e of (S.expRaw||[]).filter(e=>e.date&&!amexFixed.has(e.id))){const n=norm(e.label||""),acc=S.accounts.find(a=>a.id===e.account);
    if(e.credit&&/^(vir|virement)\b/.test(n)&&ownRe().test(n)&&!matchRecurring(e.label,acc,{noName:true})){amexFixed.add(e.id);
      try{await S.db.doc("expenses/"+e.id).update({credit:false,internal:true,planned:false,coveredBy:null,cat:"Autres"})}catch(_){}}
    else if(acc&&REPAY.test(n)&&!e.planned&&(!e.credit||e.coveredBy==="Paiement en plusieurs fois"||e.coveredBy==null)){const r=matchRecurring(e.label,acc,{amount:+e.amount,date:e.date});if(r&&isCredit(r)){amexFixed.add(e.id);
      try{await S.db.doc("expenses/"+e.id).update({credit:true,internal:true,planned:true,coveredBy:r.name,cat:"Crédits & dettes"});
        const k=e.date.slice(0,7),pd=paidIn(k)[r.id],other=r.account&&r.account!==e.account;
        // le même argent que le virement : la charge garde son montant (104 €) et son compte, une seule fois
        if(!pd||(other&&pd.acc===e.account)){const ow=r.payer&&r.payer!=="commun"?{o:r.payer}:{};await S.db.doc("months/"+k)[S.months[k]?"update":"set"]({...(S.months[k]?{}:{label:mLabel(k)}),paid:{[r.id]:other?{d:e.date,a:amtFor(r,k)||+e.amount,acc:r.account,via:e.account,...ow}:{d:e.date,a:+e.amount,acc:e.account,...ow}}})}}catch(_){}}}}
  // mes achats payés avec le compte de l'autre : on les partage pour qu'il/elle les voie (ce que je lui dois)
  if(PRIV())for(const e of (S.expRaw||[]).filter(e=>e.payer===S.me&&!amexFixed.has("sh"+e.id))){const ao=window.BF_accOwner(e.account);if(ao&&ao!=="commun"&&ao!==S.me){amexFixed.add("sh"+e.id);try{await S.db.doc("expenses/"+e.id).update({sharedWith:ao})}catch(_){}}}
  // paiement compté sur la mauvaise des deux charges du même nom (247 € sur le prêt de 104 €) : on le déplace
  for(const[k,m]of Object.entries(S.months||{})){if(k<shiftM(CUR,-3))continue;for(const[id,pd]of Object.entries(m.paid||{})){const r=S.recurring.find(x=>x.id===id);if(!r||!pd||amexFixed.has("sib"+k+id))continue;
    const r2=sibByAmt(r,pd.a,pd.d);if(r2.id!==r.id&&!(m.paid||{})[r2.id]){amexFixed.add("sib"+k+id);
      try{await S.db.doc("months/"+k).update({paid:{[r2.id]:pd,[id]:null}})}catch(_){}}}}
  // plus de prélèvement Amex depuis 45 jours : on la note comme rangée, une location ponctuelle ne la fera pas revenir
  const ax=(S.expRaw||[]).filter(e=>e.date&&(e.amex||isAmex(norm(e.label||"")))),last=ax.reduce((m,e)=>e.date>m.date?e:m,{date:""});
  if(last.date&&!((S.mine&&S.mine.amexUntil)||S.settings.amexUntil)&&Date.now()-new Date(last.date+"T12:00:00")>=45*864e5&&!amexFixed.has("~until")){amexFixed.add("~until");
    try{await S.db.doc(mineDoc()).update({amexUntil:last.month||shiftM(last.date.slice(0,7),-1)})}catch(_){}}}
async function autoEndCredits(){
  if(ending||!S.db||!S.expRaw)return;ending=true;
  const last={};S.expRaw.forEach(e=>{if(!last[e.account]||e.date>last[e.account])last[e.account]=e.date});
  // mêmes regroupements que l'écran Crédits (1er paiement différent rattaché à la suite), compte par compte
  const byAcc={};S.expRaw.filter(e=>e.credit&&!e.planned).forEach(e=>{(byAcc[e.account]=byAcc[e.account]||[]).push(e)});
  const g={};for(const[acc,l]of Object.entries(byAcc))for(const x of Object.values(crGroups(l)))g[acc+"|"+x.k]=x.list;
  const days=(a,b)=>(new Date(b)-new Date(a))/864e5;
  let n=0;
  const today=now.toISOString().slice(0,10);
  for(const l of Object.values(g)){const lastD=l.reduce((m,e)=>e.date>m?e.date:m,"");const lb=norm(l[0].label);
    // nombre d'échéances : écrit dans le libellé (4X), sinon 4 par défaut pour PayPal, Klarna, Scalapay…
    const nb=+((lb.match(/\b(\d+) ?(?:x|fois)\b/)||[])[1]||(/paypal|klarna|scalapay|oney|floa|alma/.test(lb)?4:0));
    // date estimée de la dernière échéance : une par mois après la dernière vue
    const endD=nb?(()=>{const d=new Date(lastD);d.setMonth(d.getMonth()+Math.max(0,nb-l.length));return d.toISOString().slice(0,10)})():null;
    const done=(nb&&l.length>=nb)||(endD&&endD<today)||days(lastD,last[l[0].account])>40||(!nb&&days(lastD,today)>45);
    if(done){for(const e of l){try{await S.db.doc("expenses/"+e.id).update({planned:true,coveredBy:"terminé"});n++}catch(_){}}}}
  if(n)toast(`Paiements en plusieurs fois terminés retirés de la liste`);
  ending=false;
}
// crédit ou paiement fractionné : catégorie Crédits, ou nom d'un organisme de paiement en plusieurs fois (une ligne PayPal 4x peut être rangée en Loisirs, Transport…)
const CREDIT_NAME=/paypal|klarna|scalapay|cofidis|\boney\b|\bfloa\b|\balma\b|sofinco|cetelem|personal finance|bnp pf|franfinance|cofinoga|younited|financo|credit moderne|carrefour banque|\bpret\b|credit|plusieurs fois|\b\d+ ?x\b|shein|iphone/;
const isCredit=r=>!/frais|tenue de compte|decouvert/.test(norm(r.name))&&(r.cat==="Crédits & dettes"||CREDIT_NAME.test(norm(r.name)));
const isCreditName=(name,label)=>{const r=S.recurring.find(x=>x.name===name);return r?isCredit(r):BNPL_IMP.test(norm(label||""))};
// achats qui reviennent chaque mois au même montant chez le même marchand (Amazon 4x sur une carte…) : peut-être un paiement en plusieurs fois
const repKey=e=>merchant(e.label)+"|"+(+e.amount).toFixed(2);
function repeatCands(){const no=new Set([...((S.mine&&S.mine.notCredit)||[]),...(S.settings.notCredit||[])]),g={};
  (S.expRaw||[]).filter(e=>!e.credit&&!e.internal&&!e.amex&&e.date&&+e.amount>=10&&e.date>=shiftM(CUR,-6)+"-01"&&(!PRIV()||e.payer!==OTHER())).forEach(e=>{const k=repKey(e);if(!no.has(k))(g[k]=g[k]||[]).push(e)});
  return Object.entries(g).map(([k,l])=>{l.sort((a,b)=>a.date.localeCompare(b.date));const ms=[...new Set(l.map(e=>e.date.slice(0,7)))];return{k,l,ms,m:merchant(l[0].label),a:+l[0].amount}})
    .filter(x=>x.ms.length>=2&&x.ms.length===x.l.length&&x.ms.every((m,i)=>!i||monthsBetween(x.ms[i-1],m)===1)&&x.ms[x.ms.length-1]>=shiftM(CUR,-1)&&!matchRecurring(x.l[0].label))}
function vCredits(){
  const sq=S.settings.splitQ??.5, bm=baseM(), who=PRIV()&&S.crWho&&S.crWho!==S.me?"tous":S.crWho||"tous";
  const sh=(r,W)=>shOf(W,r.payer,sq);
  const W=who==="quentin"?"q":who==="juliette"?"j":"f";
  const list=S.recurring.filter(r=>r.active&&isCredit(r)&&!finished(r)&&sh(r,W)>0);
  const left=r=>r.until?Math.max(0,monthsBetween(bm,r.until)+1):null;
  const rows=list.map(r=>{const m=amtFor(r,bm)||+r.amount||0,n=left(r);
    const tot=r.installments?+r.installments:null, done=tot&&r.from?Math.max(0,Math.min(tot,monthsBetween(r.from,bm))):null;
    let due=0;if(n!=null)for(let i=0;i<n;i++)due+=amtFor(r,shiftM(bm,i));
    return{r,m:m*sh(r,W),n,due:due*sh(r,W),tot,done}}).sort((a,b)=>(a.r.until||"9999").localeCompare(b.r.until||"9999"));
  const now_=rows.reduce((s,x)=>s+x.m,0), dueAll=rows.reduce((s,x)=>s+x.due,0), noEnd=rows.filter(x=>x.n==null);
  const months=[...Array(13)].map((_,i)=>shiftM(bm,i)), byM=months.map(k=>list.reduce((s,r)=>s+amtFor(r,k)*sh(r,W),0)), maxM=Math.max(1,...byM);
  const free=byM[0]-byM[6], lastEnd=rows.filter(x=>x.r.until).map(x=>x.r.until).sort().pop();
  // vu dans les relevés
  const seen=S.expRaw?S.expRaw.filter(e=>e.credit&&shOf(W,e.payer,sq)>0):[];
  const unplanned=seen.filter(e=>!e.planned);
  const um=crGroups(unplanned);
  const lastSeen=seen.reduce((m,e)=>e.date>m?e.date:m,"");const recent=g=>g.list.some(e=>e.date>=shiftM(lastSeen.slice(0,7),-1)+"-01");
  const hist={};seen.forEach(e=>{hist[e.month]=(hist[e.month]||0)+(+e.amount||0)*shOf(W,e.payer,sq)});
  const hk=Object.keys(hist).sort().slice(-6);
  const pc=r=>r.payer==="commun"?"c":r.payer==="juliette"?"j":"q";
  return `
  <div class="head"><p class="small muted" style="margin:0;max-width:60ch">Tous les crédits et paiements en 2, 3, 4 fois ou plus, avec ce qu'il reste à payer et quand chacun se termine. Les montants se modifient dans le Prévisionnel.</p>
    <div class="seg" role="group" aria-label="Pour qui">${[["tous",PRIV()?"Tout":"Foyer"],["quentin","Quentin"],["juliette","Juliette"]].filter(([k])=>!PRIV()||k!==OTHER()).map(([k,l])=>`<button data-crw="${k}" aria-pressed="${who===k}">${l}</button>`).join("")}</div></div>
  <div class="kpis">
    <div class="kpi"><span class="label">Par mois</span><span class="v">${eur(now_,0)}</span><span class="small muted">en ${mLabel(bm).toLowerCase()}</span></div>
    <div class="kpi"><span class="label">Reste à payer</span><span class="v">${eur(dueAll,0)}</span><span class="small muted">${noEnd.length?`hors ${noEnd.length} sans fin connue`:"au total"}</span></div>
    <div class="kpi"><span class="label">En cours</span><span class="v">${rows.length}</span><span class="small muted">${lastEnd?`dernier fini en ${mLabel(lastEnd).toLowerCase()}`:""}</span></div>
    <div class="kpi"><span class="label">Libéré dans 6 mois</span><span class="v" style="color:var(--good)">${eur(Math.max(0,free),0)}</span><span class="small muted">par mois</span></div>
  </div>
  ${(()=>{const rc=repeatCands();return rc.length?`<div class="card" style="border-color:var(--warn)"><h2>Peut-être en plusieurs fois</h2>
    <p class="small muted" style="margin:6px 0 10px">Ces achats reviennent chaque mois, au centime près, chez le même marchand. Si c'est un paiement en plusieurs fois (Amazon 4x…), dis-le : l'app le suivra et calculera ce qu'il reste.</p>
    <div class="rows small">${rc.map(x=>`<div class="row" style="flex-wrap:wrap;gap:6px"><span><b>${esc(x.m)}</b> · ${eur(x.a)} <span class="muted">en ${x.ms.map(m=>MN[+m.slice(5)-1].toLowerCase()).join(", ")}${(S.accounts.find(a=>a.id===x.l[0].account)||{}).name?` · ${esc(S.accounts.find(a=>a.id===x.l[0].account).name)}`:""}</span></span>
      <span style="display:flex;gap:6px"><button class="btn small primary" data-mkcr="${esc(x.k)}">Oui, en plusieurs fois</button><button class="btn small ghost" data-nocr="${esc(x.k)}">Non</button></span></div>`).join("")}</div></div>`:""})()}
  ${Object.values(um).some(recent)?`<div class="card" style="border-color:var(--warn)"><h2>Vus dans tes relevés, pas dans tes charges</h2>
    <p class="small muted" style="margin:6px 0 10px">Ces échéances sont prélevées mais l'app ne les prévoit pas : ajoute-les avec le nombre de fois restant pour qu'elles comptent dans le Plan et le Prévisionnel.</p>
    ${Object.values(um).filter(recent).sort((a,b)=>b.t-a.t).map(g=>{const last=g.last,fst=g.first;
      return `<div class="cut"><div class="cut-h"><span><b>${esc(g.k)}</b> <span class="small muted">· ${g.list.length} prélèvement${g.list.length>1?"s":""}, le 1er vu le ${dmy(fst.date)}${Math.abs(+fst.amount-+last.amount)>0.005?` (${eur(+fst.amount)})`:""}, dernier le ${dmy(last.date)} : ${eur(+last.amount)}</span></span><span class="amt">${eur(g.t)}</span></div>
      <form class="form crAdd" data-name="${esc(g.k)}" data-m="${esc(g.m)}" data-acc="${esc(last.account)}" data-payer="${esc(last.payer)}" data-day="${+last.date.slice(8)}" data-ids="${esc(g.list.map(e=>e.id).join(","))}" data-last="${last.date.slice(0,7)}" data-fa="${+fst.amount}" style="margin-top:8px">
        <label>Montant par mois<input name="amt" type="number" step="0.01" inputmode="decimal" value="${(+last.amount).toFixed(2)}"></label>
        <label>En tout (nombre de fois)<input name="tot" type="number" min="1" max="600" inputmode="numeric" placeholder="ex. 12" value="${g.nb||""}" required></label>
        <label>1er prélèvement<input name="first" type="month" value="${fst.date.slice(0,7)}"></label>
        <p class="small muted crLeft" style="grid-column:1/-1;margin:0">${crLeftTxt(fst.date.slice(0,7),g.nb,last.date.slice(0,7))}${g.maybeEarlier?` L'historique de ce compte commence le ${dmy(g.histStart)} : si le 1er prélèvement est plus ancien, corrige le mois ci-dessus.`:""}</p>
        <button class="btn" type="submit">Ajouter aux charges</button><button class="btn ghost" type="button" data-crdone="${esc(g.k)}" data-ids="${esc(g.list.map(e=>e.id).join(","))}">Déjà terminé</button></form></div>`}).join("")}</div>`:""}
  <div class="card"><h2>Mois par mois</h2><p class="small muted" style="margin:4px 0 12px">Total des échéances prévues pour les 12 prochains mois.</p>
    <div class="projbars" style="grid-template-columns:repeat(13,1fr)">${months.map((k,i)=>`<div class="pb"><div class="pb-bars"><i class="pb-a" style="height:${byM[i]/maxM*100}%;background:var(--warn)"></i></div><span class="pb-v num">${Math.round(byM[i])}</span><span class="pb-m">${SH[+k.slice(5)-1].replace(".","")}</span></div>`).join("")}</div></div>
  <div class="card"><h2>En cours</h2>
    ${rows.length?rows.map(x=>`<div class="cut${x.r.payer==="juliette"?" jrow":""}"><div class="cut-h"><span><b>${esc(x.r.name)}</b> <span class="pill ${pc(x.r)}">${x.r.payer==="commun"?"Commun":PAYERS[x.r.payer]}</span></span><span class="amt"><b>${eur(x.m)}</b><span class="muted small"> /mois</span></span></div>
      ${x.tot&&x.done!=null?`<div class="bar" style="margin:8px 0 4px"><i style="width:${x.done/x.tot*100}%;background:var(--good)"></i></div>`:""}
      <div class="cut-f small"><span class="muted">${x.n==null?`<b style="color:var(--warn)">Durée inconnue</b> : précise « il reste N fois » dans le Prévisionnel`:`${x.tot&&x.done!=null?`${x.done}/${x.tot} payées · `:""}reste ${x.n} fois · fin ${mLabel(x.r.until).toLowerCase()}`}${x.r.day?` · le ${x.r.day}`:""}${S.accounts.find(a=>a.id===x.r.account)?` · ${esc(S.accounts.find(a=>a.id===x.r.account).name)}`:""}</span>${x.n!=null?`<span>reste dû <b>${eur(x.due)}</b></span>`:""}</div></div>`).join(""):`<div class="empty">Aucun paiement en plusieurs fois en cours.</div>`}
    <button class="btn" data-go="prev" style="margin-top:12px">Modifier dans le Prévisionnel ›</button></div>
  ${hk.length?`<div class="card"><h2>Payé d'après tes relevés</h2><div class="rows small" style="margin-top:10px">${hk.map(k=>`<div class="row"><span>${mLabel(k)}</span><span class="amt">${eur(hist[k])}</span></div>`).join("")}</div>
    <details style="margin-top:10px"><summary class="small">Chaque prélèvement</summary><div class="rows small" style="margin-top:6px">${seen.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(e=>`<div class="row"><span><span class="num muted">${e.date.slice(8)}/${e.date.slice(5,7)}</span> ${esc(e.label)} ${e.coveredBy==="terminé"?`<span class="pill">terminé</span>`:e.planned?`<span class="muted">→ ${esc(e.coveredBy)}</span>`:`<span class="pill warn">non prévu</span>`}</span><span class="amt">${eur(+e.amount)}</span></div>`).join("")}</div></details></div>`:""}`;
}
function vAnalyseDetail(scope,months){
  const sq=S.settings.splitQ??.5, W=scope==="quentin"?"q":"j";
  const share=p=>scope==="foyer"?1:p==="commun"?(scope==="quentin"?sq:1-sq):p===scope?1:0;
  const itemV=i=>scope==="foyer"?i.c+i.j+i.q:i.c*share("commun")+i[W];
  const data=months.map(m=>{const md=monthData(m);const cats={};const add=(c,v)=>{if(v)cats[c]=(cats[c]||0)+v};
    md.items.forEach(i=>add(i.cat,itemV(i)));
    S.expenses.filter(e=>e.month===m&&!e.internal).forEach(e=>add(e.cat||"Autres",(+e.amount||0)*share(e.payer)));
    return{m,cats,total:Object.values(cats).reduce((a,b)=>a+b,0),rev:scope==="foyer"?md.rev.q+md.rev.j:md.rev[W]}});
  const n=data.length, avg=c=>data.reduce((s,d)=>s+(d.cats[c]||0),0)/n;
  const cats=[...new Set(data.flatMap(d=>Object.keys(d.cats)))].sort((a,b)=>avg(b)-avg(a));
  const avgTot=data.reduce((s,d)=>s+d.total,0)/n;
  return `<details class="card"><summary><h2 style="display:inline">Tout le budget, mois par mois</h2> <span class="small muted">charges fixes comprises</span></summary>
    <div class="tablebox" style="margin-top:10px"><table>
    <thead><tr><th>Poste</th>${months.map(m=>`<th class="r">${SH[+m.slice(5)-1]} ${m.slice(2,4)}</th>`).join("")}<th class="r">Moyenne</th></tr></thead>
    <tbody>${cats.map(c=>`<tr><td>${esc(c)}</td>${data.map(d=>`<td class="amt">${eur(d.cats[c]||0,0)}</td>`).join("")}<td class="amt"><b>${eur(avg(c),0)}</b></td></tr>`).join("")}
    <tr><td><b>Total</b></td>${data.map(d=>`<td class="amt"><b>${eur(d.total,0)}</b></td>`).join("")}<td class="amt"><b>${eur(avgTot,0)}</b></td></tr>
    <tr><td>Revenus</td>${data.map(d=>`<td class="amt">${eur(d.rev,0)}</td>`).join("")}<td class="amt">${eur(data.reduce((s,d)=>s+d.rev,0)/n,0)}</td></tr></tbody></table></div></details>`;
}
/* ---------- prévisionnel personnel (comme le tableau Numbers) ---------- */
const DURS=[0,2,3,4,5,6,10,12,18,24,36,48,60,72,84,120];
// paiement fini : plus aucune échéance à partir du prochain mois payé -> la ligne disparaît
const finished=r=>!!(r.until&&r.until<baseM());
const baseM=()=>now.getDate()>=20?shiftM(CUR,1):CUR;
const REST=[1,2,3,4,5,6,7,8,9,10,11,12,18,24,36,48,60,72];
// valeur du menu : "t:N" = N fois au total (avec 1re échéance), "r:N" = il reste N échéances à partir du prochain mois payé
function durValue(r){if(r.installments)return "t:"+r.installments;if(r.until){const n=monthsBetween(baseM(),r.until)+1;return n>0?"r:"+n:"r:0"}return "0"}
function durFromValue(v,from){if(v==="0"||!v)return{installments:null,until:null};const[k,n]=v.split(":");
  if(k==="t")return durFields(+n,from);const b=baseM();return{installments:null,until:shiftM(b,+n-1)}}
const durFields=(n,from)=>n?{installments:n,from:from||CUR,until:shiftM(from||CUR,n-1)}:{installments:null,until:null};
const monthsBetween=(a,b)=>{const[y1,m1]=a.split("-").map(Number),[y2,m2]=b.split("-").map(Number);return (y2-y1)*12+(m2-m1)};
// réglages d'une ligne du prévisionnel, repliés derrière un résumé court
function rowCtl(r){const a=S.accounts.find(x=>x.id===r.account);const e=everyOf(r);const v=durValue(r);
  const parts=[a?esc(a.name):`<b style="color:var(--warn)">compte à choisir</b>`,r.day?`le ${r.day}`:"",e>1?(FREQS.find(f=>f[0]===e)||[0,e+" mois"])[1].toLowerCase():"",v.startsWith("r:")?`reste ${v.slice(2)}×`:v.startsWith("t:")?`${v.slice(2)}× au total`:""].filter(Boolean).join(" · ");
  const open=S.openCtl===r.id||!a;
  return `<details class="rowctl" data-ctl="${r.id}" ${open?"open":""}><summary class="small muted">${parts} <span class="edit">modifier</span></summary>${accSelect(r)}${daySel(r)}${freqSel(r)}${durSelect(r)}</details>`}
function freqInfo(r){const e=everyOf(r);if(e<=1)return "";const n=nextDue(r),lbl=(FREQS.find(f=>f[0]===e)||[0,`Tous les ${e} mois`])[1].toLowerCase();
  return `<span class="pill c">${lbl}${n?` · prochain ${SH[+n.slice(5)-1]} ${n.slice(2,4)}`:""} · ≈ ${eur((+r.amount||0)/e)}/mois</span>`}
function freqSel(r){const e=everyOf(r);const opts=FREQS.some(f=>f[0]===e)?FREQS:[...FREQS,[e,`Tous les ${e} mois`]];
  return `<div class="durbox"><select class="accsel" data-freq="${r.id}" aria-label="Fréquence de ${esc(r.name)}">${opts.map(([v,l])=>`<option value="${v}" ${v===e?"selected":""}>${l}</option>`).join("")}</select>${e>1?`<label class="small muted durfrom">prochain paiement <input type="month" data-anchor="${r.id}" value="${nextDue(r)||anchorOf(r)}"></label>`:""}</div>`}
// m : mois affiché (colonne choisie dans le Prévisionnel), sinon le mois en cours
function durInfo(r,m){const M=m||CUR;if(!r.installments&&r.until){const left=monthsBetween(m||baseM(),r.until)+1,fin=`${SH[+r.until.slice(5)-1]} ${r.until.slice(2,4)}`;
    return left<1?`<span class="pill">terminé en ${fin}</span>`:`<span class="pill q">reste ${left}× · fin ${fin}</span>`}
  if(!r.installments||!r.from)return "";const n=+r.installments,end=shiftM(r.from,n-1),i=monthsBetween(r.from,M)+1;
  const fin=`${SH[+end.slice(5)-1]} ${end.slice(2,4)}`;
  return M>end?`<span class="pill">terminé en ${fin}</span>`:i<1?`<span class="pill q">${n}× · début ${SH[+r.from.slice(5)-1]} ${r.from.slice(2,4)}</span>`:`<span class="pill q">échéance ${i}/${n} · fin ${fin}</span>`}
function durOptions(cur){const bm=baseM(),bl=`${SH[+bm.slice(5)-1]}`;
  const tot=DURS.filter(d=>d).map(d=>`<option value="t:${d}" ${cur==="t:"+d?"selected":""}>${d} fois au total</option>`).join("");
  const curN=cur.startsWith("r:")?+cur.slice(2):null;const rs=curN&&!REST.includes(curN)&&curN>0?[...REST,curN].sort((a,b)=>a-b):REST;
  const rest=rs.map(d=>`<option value="r:${d}" ${cur==="r:"+d?"selected":""}>Il reste ${d} fois</option>`).join("");
  return `<option value="0" ${cur==="0"?"selected":""}>Sans fin</option>${cur==="r:0"?`<option value="r:0" selected>Terminé</option>`:""}<optgroup label="Il reste… (à partir de ${bl})">${rest}</optgroup><optgroup label="Durée totale">${tot}</optgroup>`}
function durSelect(r){const v=durValue(r),mode=v==="0"?"0":v[0],n=v==="0"?"":+v.slice(2);
  return `<div class="durbox"><select class="accsel" data-durmode="${r.id}" aria-label="Durée de ${esc(r.name)}">
    <option value="0" ${mode==="0"?"selected":""}>Sans fin</option><option value="r" ${mode==="r"?"selected":""}>Il reste…</option><option value="t" ${mode==="t"?"selected":""}>Durée totale…</option></select>
    ${mode!=="0"?`<label class="durfrom small muted">${mode==="r"?"il reste":"en"} <input class="inl durn" type="number" min="${mode==="r"?0:1}" max="600" step="1" inputmode="numeric" data-durn="${r.id}" value="${n}" aria-label="Nombre d'échéances"> fois</label>`:""}
    ${mode==="t"?`<label class="small muted durfrom">1re échéance <input type="month" data-durfrom="${r.id}" value="${r.from||CUR}"></label>`:""}</div>`}
function durFormFields(id){return `<label>Durée<select id="${id}M"><option value="0">Sans fin</option><option value="r">Il reste…</option><option value="t">Durée totale…</option></select></label>
      <label>Nombre de fois<input id="${id}N" type="number" min="1" max="600" step="1" inputmode="numeric" placeholder="ex. 53"></label>`}
function durFormValue(id){const m=document.getElementById(id+"M").value,n=parseInt(document.getElementById(id+"N").value,10);return m==="0"||!(n>0)?"0":m+":"+n}
// mois où la charge n'a plus (ou pas encore) d'échéance : la ligne est masquée dans la vue un-mois-à-la-fois
const outCls=(r,ks)=>ks.map((k,i)=>inMonth(r,k)&&freqDue(r,k)?"":"out"+i).join(" ");
function daySel(r){return `<label class="small muted durfrom dayl">Prélevé le <input class="inl durn" type="number" min="1" max="31" inputmode="numeric" data-pday="${r.id}" value="${r.day||""}" placeholder="—" aria-label="Jour du prélèvement de ${esc(r.name)}"></label>`}
function accSelect(r){
  const grp=[["quentin","Comptes de Quentin"],["juliette","Comptes de Juliette"],["commun","Comptes joints"]].map(([o,l])=>{const list=S.accounts.filter(a=>ownerOf(a)===o).sort((a,b)=>(a.order||0)-(b.order||0));
    return list.length?`<optgroup label="${l}">${list.map(a=>`<option value="${a.id}" ${a.id===r.account?"selected":""}>${esc(a.name)}</option>`).join("")}</optgroup>`:""}).join("");
  const ghost=r.account&&!S.accounts.some(a=>a.id===r.account)?`<option value="${esc(r.account)}" selected>Compte de ${PRIV()?PAYERS[OTHER()]:"l'autre"}</option>`:"";
  return `<select class="accsel${r.account?"":" missing"}" data-pacc="${r.id}" aria-label="Compte de prélèvement de ${esc(r.name)}"><option value="">Compte à choisir</option>${ghost}${grp}</select>`}
function prevSeg(){const w=S.prevWho||"tout";return `<div class="seg" role="group" aria-label="Vue" style="margin:0 0 4px">${[["tout","Tout"],["commun","Commun"],["juliette","Juliette"],["quentin","Quentin"]].filter(([k])=>!PRIV()||k!==OTHER()).map(([k,l])=>`<button data-pw="${k}" aria-pressed="${w===k}">${l}</button>`).join("")}</div>`}
// ce que chaque personne doit mettre sur chaque compte pour un mois complet (sans marge ni solde)
function dues(k,W,opt={}){
  const who=W==="q"?"quentin":"juliette", p=plan(k,{full:true});
  const sal=p.accs.find(x=>x.a.salary&&ownerOf(x.a)===who);
  const rows=p.accs.filter(x=>x!==sal).map(x=>({a:x.a,v:x.ch.reduce((s,c)=>s+c[W],0)})).filter(r=>r.v>0.005);
  const salNeed=sal?sal.ch.reduce((s,c)=>s+c[W],0):0;
  const loose=S.recurring.filter(r=>r.active&&r.payer===who&&!p.accs.some(x=>x.a.id===r.account)).reduce((s,r)=>s+amtFor(r,k),0);
  const tot=rows.reduce((s,r)=>s+r.v,0), sav=opt.noGoals?0:goalsFor(k,W);
  return{sal,rows,salNeed,loose,tot,sav,rest:revFor(k,W)-tot-salNeed-loose-sav};
}
// prélèvement d'une carte à débit différé au mois k : les achats du mois d'avant (réels, ou estimés s'il n'est pas fini)
function cardDebit(a,k){const pk=shiftM(k,-1);if(a.deferredUntil&&pk>=a.deferredUntil)return{v:0,est:false,c:0};
  const L=cardOps(a),bc=budgetCats(k),A=e=>+e.amount||0;
  const of=m=>L.filter(e=>e.date.slice(0,7)===m),sum=l=>l.reduce((t,e)=>t+A(e),0),cs=l=>l.filter(e=>bc.has(e.cat)).reduce((t,e)=>t+A(e),0);
  const past=[1,2,3].map(i=>of(shiftM(CUR,-i))).filter(l=>l.length),avg=past.length?past.reduce((t,l)=>t+sum(l),0)/past.length:0,avgC=past.length?past.reduce((t,l)=>t+cs(l),0)/past.length:0;
  if(pk<CUR){const l=of(pk);return{v:sum(l),est:false,c:cs(l)}}
  if(pk===CUR){const l=of(CUR),d=now.getDate(),dim=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),so=sum(l);
    const v=d>=dim?so:Math.max(so,d>=7?so/d*dim:avg);return{v,est:d<dim,so,c:so?cs(l)*v/so:avgC}}
  return{v:avg,est:true,c:avgC}}
function cardRows(see,cells,only){const cards=S.accounts.filter(a=>a.deferredCard&&see(ownerOf(a)==="juliette"?"j":"q")&&(!only||ownerOf(a)===only));if(!cards.length)return "";
  return `<tr class="sec"><td colspan="6" style="padding-top:16px"><span class="pill" style="font-size:13px">Cartes à débit différé</span></td></tr>`+cards.map(a=>`<tr><td>${esc(a.name)}<div class="small muted">achats du mois d'avant (≈ : estimé)</div></td>${cells(k=>{const d=cardDebit(a,k);return d.v?`${d.est?"≈ ":""}${eur(d.v,0)}${d.c>=1?`<div class="small muted">dont courses ${eur(d.c,0)}</div>`:""}${d.est&&d.so?`<div class="small muted">${eur(d.so,0)} déjà</div>`:""}`:"—"})}<td></td></tr>`).join("")}
function vPrevAll(){
  const ks=[0,1,2,3].map(i=>shiftM(CUR,i)), sq=S.settings.splitQ??.5;
  const pc=S.prevCol??(now.getDate()>=20?1:0), col=i=>`pcol${i===pc?" on":""}`;
  const by=w=>S.recurring.filter(r=>r.active&&!finished(r)&&r.payer===w).sort((a,b)=>(a.order||0)-(b.order||0));
  const tot=(list,k)=>list.reduce((s,r)=>s+amtFor(r,k),0);
  const cells=f=>ks.map((k,i)=>`<td class="amt ${col(i)}">${f(k)}</td>`).join("");
  const inp=(r,k)=>{const v=amtFor(r,k);return `<input class="inl" data-pa="${r.id}|${k}" type="number" step="0.01" inputmode="decimal" value="${v?Math.round(v*100)/100:""}" placeholder="—" aria-label="${esc(r.name)} ${mLabel(k)}">`};
  const sec=(t,c)=>`<tr class="sec"><td colspan="6" style="padding-top:16px"><span class="pill ${c}" style="font-size:13px">${t}</span></td></tr>`;
  const lines=list=>list.map(r=>`<tr class="${r.payer==="juliette"?"jrow":""} ${outCls(r,ks)}"><td>${esc(r.name)} ${durInfo(r,ks[pc])} ${freqInfo(r)}<div class="small muted">${esc(r.cat)}</div>${rowCtl(r)}</td>${cells(k=>inp(r,k))}<td></td></tr>`).join("");
  const C=by("commun"),J=by("juliette"),Q=by("quentin");
  const pay=(W,name)=>{const ds=ks.map(k=>dues(k,W));const accIds=[...new Set(ds.flatMap(d=>d.rows.map(r=>r.a.id)))];
    const nm=id=>{const a=S.accounts.find(x=>x.id===id)||ds.flatMap(d=>d.rows).find(r=>r.a.id===id).a;const own=ownerOf(a);return own!=="commun"&&own!==(W==="q"?"quentin":"juliette")?`${esc(a.name)} <span class="small muted">(sa part des achats communs)</span>`:esc(a.name)};
    return `${sec(`Ce que ${name} doit mettre`,W)}
      ${accIds.map(id=>`<tr><td>→ ${nm(id)}</td>${ks.map((k,i)=>{const r=ds[i].rows.find(x=>x.a.id===id);return `<td class="amt ${col(i)}">${r?eur(r.v):"—"}</td>`}).join("")}<td></td></tr>`).join("")}
      ${ds.some(d=>d.salNeed)?`<tr><td>Prélèvements sur ${esc(ds.find(d=>d.sal)?.sal.a.name||"")}<div class="small muted">à laisser sur le compte salaire</div></td>${ks.map((k,i)=>`<td class="amt ${col(i)}">${eur(ds[i].salNeed)}</td>`).join("")}<td></td></tr>`:""}
      ${ds.some(d=>d.loose)?`<tr><td>Charges perso sans compte précisé</td>${ks.map((k,i)=>`<td class="amt ${col(i)}">${eur(ds[i].loose)}</td>`).join("")}<td></td></tr>`:""}
      ${ds.some(d=>d.sav)?`<tr><td>→ Épargne (objectifs)<div class="small muted">à virer sur l'épargne</div></td>${ks.map((k,i)=>`<td class="amt ${col(i)}">${eur(ds[i].sav)}</td>`).join("")}<td></td></tr>`:""}
      <tr><td><b>Total</b></td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><b>${eur(ds[i].tot+ds[i].salNeed+ds[i].loose+ds[i].sav)}</b></td>`).join("")}<td></td></tr>
      <tr><td>Revenus</td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><input class="inl" data-pr2="${W}|${k}" type="number" step="0.01" inputmode="decimal" value="${revSet(k,W)?revFor(k,W):""}" placeholder="à saisir" aria-label="Revenus ${name} ${mLabel(k)}"></td>`).join("")}<td></td></tr>
      <tr><td><b>Reste</b></td>${ks.map((k,i)=>`<td class="amt ${col(i)}" style="color:var(--${ds[i].rest<0?"bad":"good"})"><b>${eur(ds[i].rest)}</b></td>`).join("")}<td></td></tr>`};
  return `
  <div class="card"><div class="head"><h2>Prévisionnel du foyer</h2></div>
    <p class="small muted" style="margin:6px 0 0">${PRIV()?"Charges communes, puis les tiennes, puis ce que tu dois mettre sur chaque compte pour le mois complet.":"Charges communes, puis celles de Juliette et les tiennes, puis ce que chacun doit mettre sur chaque compte pour le mois complet."} Le commun est partagé à ${Math.round(sq*100)} / ${100-Math.round(sq*100)}. La carte BoursoBank inclut ses paiements fractionnés et, une fois le relevé importé, les achats réels du mois précédent. Aucune estimation n'est ajoutée.</p>
    <div class="seg mob" role="group" aria-label="Mois" style="margin-top:10px">${ks.map((k,i)=>`<button data-pcol="${i}" aria-pressed="${i===pc}">${SH[+k.slice(5)-1]}</button>`).join("")}</div>
    <div class="tablebox" style="margin-top:10px"><table class="prevt" data-pc="${pc}">
    <thead><tr><th>Ligne</th>${ks.map((k,i)=>`<th class="r ${col(i)}">${MN[+k.slice(5)-1]}<div style="text-transform:none;letter-spacing:0;font-weight:400">paie de ${MN[+shiftM(k,-1).slice(5)-1].toLowerCase()}</div></th>`).join("")}<th></th></tr></thead>
    <tbody>
      ${sec("Charges communes","c")}${lines(C)}
      <tr><td><b>Total commun</b></td>${cells(k=>`<b>${eur(tot(C,k))}</b>`)}<td></td></tr>
      <tr><td class="small muted">dont Quentin (${Math.round(sq*100)} %)</td>${cells(k=>`<span class="small">${eur(tot(C,k)*sq)}</span>`)}<td></td></tr>
      <tr><td class="small muted">dont Juliette (${100-Math.round(sq*100)} %)</td>${cells(k=>`<span class="small">${eur(tot(C,k)*(1-sq))}</span>`)}<td></td></tr>
      ${seeW("j")?`${sec("Charges de Juliette","j")}${lines(J)}
      <tr><td><b>Total Juliette</b></td>${cells(k=>`<b>${eur(tot(J,k))}</b>`)}<td></td></tr>`:""}
      ${seeW("q")?`${sec("Charges de Quentin","q")}${lines(Q)}
      <tr><td><b>Total Quentin</b></td>${cells(k=>`<b>${eur(tot(Q,k))}</b>`)}<td></td></tr>`:""}
      ${cardRows(W=>seeW(W),cells)}
      ${seeW("q")?pay("q","Quentin"):""}
      ${seeW("j")?pay("j","Juliette"):""}
    </tbody></table></div></div>`;
}
function vPrev(){
  if((S.prevWho||"tout")==="tout"||(PRIV()&&S.prevWho===OTHER()&&(S.prevWho="tout")))return prevSeg()+vPrevAll();
  const who=PRIV()&&S.prevWho===OTHER()?S.me:S.prevWho||S.me||"juliette", W=who==="juliette"?"j":"q", name=who==="commun"?"commun":PAYERS[who], isC=who==="commun";
  const ks=[0,1,2,3].map(i=>shiftM(CUR,i));
  const rows=S.recurring.filter(r=>r.active&&!finished(r)&&r.payer===who).sort((a,b)=>(a.order||0)-(b.order||0));
  const cell=(r,k)=>{const v=amtFor(r,k);return `<input class="inl" data-pa="${r.id}|${k}" type="number" step="0.01" inputmode="decimal" value="${v?Math.round(v*100)/100:""}" placeholder="—" aria-label="${esc(r.name)} ${mLabel(k)}">`};
  const perso=k=>rows.reduce((s,r)=>s+amtFor(r,k),0);
  // une case jamais remplie reprend la dernière valeur saisie avant elle
  const contrib=k=>isC?0:shareFor(k,W,communTot(k));
  const entered=k=>contribFor(k,W)!=null;
  const rev=k=>revFor(k,W);
  const prevM=k=>MN[+shiftM(k,-1).slice(5)-1].toLowerCase();
  const pc=S.prevCol??(now.getDate()>=20?1:0), col=(i)=>`pcol${i===pc?" on":""}`;
  return `
  <div class="head"><p class="small muted" style="margin:0;max-width:60ch">Le même tableau que dans Numbers : chaque colonne est le mois payé avec la paie du mois précédent. Une case modifiée ne change que ce mois-là ; le reste de l'app suit automatiquement.</p>
    </div>${prevSeg()}
  <div class="card"><h2>${isC?"Prévisionnel commun":"Prévisionnel de "+name}</h2>
    <div class="seg mob" role="group" aria-label="Mois" style="margin-top:10px">${ks.map((k,i)=>`<button data-pcol="${i}" aria-pressed="${i===pc}">${SH[+k.slice(5)-1]}</button>`).join("")}</div>
    <div class="tablebox" style="margin-top:10px"><table class="prevt" data-pc="${pc}">
    <thead><tr><th>Ligne</th>${ks.map((k,i)=>`<th class="r ${col(i)}">${MN[+k.slice(5)-1]}<div style="text-transform:none;letter-spacing:0;font-weight:400">paie de ${prevM(k)}</div></th>`).join("")}<th></th></tr></thead>
    <tbody>
      ${isC?"":`<tr><td><b>Charges communes</b><div class="small muted">part réelle, ${Math.round((W==="q"?(S.settings.splitQ??.5):1-(S.settings.splitQ??.5))*100)} % des charges communes</div></td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><b>${eur(contrib(k))}</b>${entered(k)?`<div class="small muted">prévu : ${eur(contribFor(k,W),0)}</div>`:""}</td>`).join("")}<td></td></tr>`}
      ${rows.map(r=>`<tr class="${r.payer==="juliette"?"jrow":""} ${outCls(r,ks)}"><td><input data-pn="${r.id}" value="${esc(r.name)}" aria-label="Nom de la ligne" style="min-width:140px;width:100%;padding:5px 8px"><div class="small muted">${esc(r.cat)} ${durInfo(r,ks[pc])} ${freqInfo(r)}</div>${rowCtl(r)}</td>${ks.map((k,i)=>`<td class="amt ${col(i)}">${cell(r,k)}</td>`).join("")}<td>${delBtn(`data-del="${r.id}"`,"d:"+r.id,"Supprimer "+r.name)}</td></tr>`).join("")}
      ${isC?(()=>{const sq=S.settings.splitQ??.5;
        const partJ=k=>perso(k)*(1-sq), partQ=k=>perso(k)*sq;
        return `<tr><td><b>Total charges communes</b></td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><b>${eur(perso(k))}</b></td>`).join("")}<td></td></tr>
        <tr><td>Part de Quentin<div class="small muted">${Math.round(sq*100)} %</div></td>${ks.map((k,i)=>`<td class="amt ${col(i)}">${eur(partQ(k))}</td>`).join("")}<td></td></tr>
        <tr><td>Part de Juliette<div class="small muted">${100-Math.round(sq*100)} %</div></td>${ks.map((k,i)=>`<td class="amt ${col(i)}">${eur(partJ(k))}</td>`).join("")}<td></td></tr>`})():`<tr><td><b>Charges perso</b></td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><b>${eur(perso(k))}</b></td>`).join("")}<td></td></tr>
      <tr><td><b>Total dépenses fixes</b></td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><b>${eur(perso(k)+contrib(k))}</b></td>`).join("")}<td></td></tr>
      <tr><td><b>Revenus prévisionnels</b></td>${ks.map((k,i)=>`<td class="amt ${col(i)}"><input class="inl" data-pr="${k}" type="number" step="0.01" inputmode="decimal" value="${revSet(k,W)?rev(k):""}" placeholder="à saisir" aria-label="Revenus ${mLabel(k)}"></td>`).join("")}<td></td></tr>
      <tr><td><b>Restant</b></td>${ks.map((k,i)=>{const v=rev(k)-perso(k)-contrib(k);return `<td class="amt ${col(i)}" style="color:var(--${v<0?"bad":"good"})"><b>${eur(v)}</b></td>`}).join("")}<td></td></tr>
      ${(()=>{const cards=S.accounts.filter(a=>a.deferredCard&&ownerOf(a)===who);if(!cards.length)return "";const cv=k=>cards.reduce((t,a)=>{const d=cardDebit(a,k);return t+d.v-d.c},0);
        return cardRows(()=>true,f=>ks.map((k,i)=>`<td class="amt ${col(i)}">${f(k)}</td>`).join(""),who)+`<tr><td><b>Restant après la carte</b><div class="small muted">hors courses (déjà dans le budget Courses)</div></td>${ks.map((k,i)=>{const v=rev(k)-perso(k)-contrib(k)-cv(k);return `<td class="amt ${col(i)}" style="color:var(--${v<0?"bad":"good"})"><b>${eur(v)}</b></td>`}).join("")}<td></td></tr>`})()}`}
    </tbody></table></div>
    <form class="form" id="prevAdd" style="margin-top:14px">
      <label>Nouvelle ligne<input id="paName" required placeholder="Matelas"></label>
      <label>Montant par mois<input id="paAmt" type="number" step="0.01" inputmode="decimal" placeholder="0,00"></label>
      <label>Catégorie<select id="paCat">${CATS.map(c=>`<option>${c}</option>`).join("")}</select></label>
      ${durFormFields("paDur")}
      <label>1re échéance <span class="small">(si durée totale)</span><input id="paFrom" type="month" value="${CUR}"></label>
      <label>Jour du prélèvement<input id="paDay" type="number" min="1" max="31" inputmode="numeric" placeholder="ex. 28"></label>
      <label>Fréquence<select id="paFreq">${FREQS.map(([v,l])=>`<option value="${v}">${l}</option>`).join("")}</select></label>
      <label>Prochain paiement <span class="small">(si pas tous les mois)</span><input id="paAnchor" type="month" value="${baseM()}"></label>
      <label>Compte<select id="paAcc"><option value="">À choisir</option>${S.accounts.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></label>
      <button class="btn primary" type="submit">Ajouter</button>
    </form></div>`;
}
function alerts(md){
  const out=[];
  const inc=(S.months[md.k]&&S.months[md.k].inc)||{};
  for(const[W,name]of[["q","Quentin"],["j","Juliette"]].filter(([W])=>seeW(W))){const o=inc[W];if(o&&!revSet(md.k,W))out.push(["good",`<b>Salaire de ${name} reçu</b> le ${dmy(o.d)} (${esc(o.l)}) : ${eur(o.a)}. <button class="btn small" data-incset="${W}" data-k="${md.k}" style="margin-left:4px">Enregistrer comme revenu de ${mLabel(md.k).toLowerCase()}</button>`])}
  const miss=[["q","Quentin"],["j","Juliette"]].filter(([W])=>seeW(W)&&!revSet(md.k,W)&&!inc[W]).map(x=>x[1]);
  if(miss.length)out.push(["warn",`<b>Revenus de ${mLabel(md.k).toLowerCase()} non saisis</b> pour ${miss.join(" et ")} : ils comptent pour 0 €. Saisis-les plus bas, dans « Revenus du mois ».`]);
  for(const[p,name,r,rev]of[["q","Quentin",md.resteQ,md.rev.q],["j","Juliette",md.resteJ,md.rev.j]].filter(([W])=>seeW(W))){
    if(r<0)out.push(["bad",`<b>${name} est dans le rouge</b> : ${eur(r)} après charges et dépenses.`]);
    else if(rev&&r<rev*.1)out.push(["warn",`<b>Reste à vivre serré pour ${name}</b> : ${eur(r)}, moins de 10 % du revenu.`]);
  }
  const cats=Object.fromEntries(byCat(md));
  for(const[c,b]of Object.entries(S.settings.budgets||{})){const s=S.expenses.filter(e=>e.month===md.k&&!e.internal&&e.cat===c).reduce((a,e)=>a+(+e.amount||0),0);
    if(b&&s>b)out.push(["bad",`<b>Budget ${esc(c)} dépassé</b> : ${eur(s)} pour ${eur(b,0)} prévus.`,c]);
    else if(b&&s>b*.8)out.push(["warn",`<b>Budget ${esc(c)} à ${Math.round(s/b*100)} %</b> : il reste ${eur(b-s)}.`,c])}
  if(md.k===CUR)for(const r of S.recurring.filter(r=>r.active&&r.budget&&amtFor(r,md.k)>0&&!(S.settings.budgets||{})[r.cat])){const d=envData(r,md.k);
    if(d.sp>d.v)out.push(["bad",`<b>${esc(r.name)} : enveloppe dépassée</b> : ${eur(d.sp,0)} pour ${eur(d.v,0)} prévus (carte comprise). <button class="btn small" data-go="analyse">Voir</button>`,r.cat]);
    else if(d.sp>d.v*.8)out.push(["warn",`<b>${esc(r.name)} à ${Math.round(d.sp/d.v*100)} %</b> : il reste ${eur(d.left,0)} pour finir le mois. <button class="btn small" data-go="analyse">Voir</button>`,r.cat])}
  {const le=S.settings.lastExport,days=le?Math.floor((now-new Date(le))/864e5):null;
    if(S.accounts.length&&(days==null||days>31))out.push(["warn",`<b>Sauvegarde</b> : ${days==null?"aucune sauvegarde exportée pour l'instant":`dernière il y a ${days} jours`}. <button class="btn small" data-go="reglages" style="margin-left:4px">Exporter</button>`])}
  out.push(...bankAlerts());
  {const since=shiftM(CUR,-1)+"-01",um={};(S.expRaw||[]).filter(e=>e.credit&&!e.planned&&e.date>=since&&(!PRIV()||e.payer===S.me||e.payer==="commun")).forEach(e=>{um[crKey(e)]=1});
    const rc=repeatCands();if(rc.length&&(md.k===CUR||md.k===baseM()))out.push(["warn",`<b>Peut-être en plusieurs fois</b> : ${rc.map(x=>`${esc(x.m)} ${eur(x.a)}`).join(", ")} revien${rc.length>1?"nent":"t"} chaque mois au même montant. <button class="btn small" data-go="credits" style="margin-left:4px">Voir</button>`]);
    const ks=Object.keys(um);if(ks.length&&(md.k===CUR||md.k===baseM()))out.push(["warn",`<b>Échéance${ks.length>1?"s":""} vue${ks.length>1?"s":""} mais pas prévue${ks.length>1?"s":""}</b> : ${ks.map(esc).join(", ")}. Ajoute-${ks.length>1?"les":"la"} avec le nombre de fois restant pour ${ks.length>1?"qu'elles comptent":"qu'elle compte"} dans le Plan. <button class="btn small" data-go="credits" style="margin-left:4px">Ajouter</button>`])}
  if(md.k===CUR||md.k===baseM()){const cs=S.recurring.map(r=>[r,chargeStatus(r)]).filter(([,c])=>c);
    const late=cs.filter(([,c])=>c.st==="late"),diff=cs.filter(([,c])=>c.st==="diff");
    if(late.length)out.push(["warn",`<b>Prélèvement${late.length>1?"s":""} pas encore vu${late.length>1?"s":""}</b> en ${MN[+CUR.slice(5)-1].toLowerCase()} : ${late.map(([r])=>`${esc(r.name)} (prévu le ${+r.day} ${MN[+CUR.slice(5)-1].toLowerCase()}${(S.accounts.find(a=>a.id===r.account)||{}).name?`, ${esc(S.accounts.find(a=>a.id===r.account).name)}`:""}) <button class="btn small" data-paidok="${esc(r.id)}">C'est passé</button>`).join(", ")}. <button class="btn small ghost" data-go="fixes" style="margin-left:4px">Voir</button>`]);
    if(diff.length)out.push(["warn",`<b>Montant prélevé différent</b> : ${diff.map(([r,c])=>{const h=seenHist(r).slice(1);return `${esc(r.name)} ${eur(c.a)} au lieu de ${eur(c.due)}${h.length?` (avant : ${h.map(x=>eur(x.a)).join(", ")})`:""} <button class="btn small" data-recamt="${esc(r.id)}|${c.a}">Passer à ${eur(c.a)}</button> <button class="btn small ghost" data-diffok="${esc(r.id)}|${md.k}">Garder ${eur(c.due)}</button>`}).join(" · ")}. Si c'est le nouveau montant, mets la charge à jour. <button class="btn small" data-go="fixes" style="margin-left:4px">Voir</button>`]);
    for(const a of S.accounts.filter(a=>a.kind!=="joint")){const f=forecast(a);if(f&&f.end<0)out.push(["bad",`<b>${esc(a.name)} : découvert prévu</b> d'ici la fin ${MN[+CUR.slice(5)-1].toLowerCase()}, ${eur(f.end)}${f.up.length?` après ${f.up.map(c=>`${esc(c.name)}${c.day?` le ${c.day}`:""}`).join(", ")}`:""}.${whyBox(a)}`])}}
  for(const a of S.accounts){if(a.balance!=null&&a.balance<0){const f=forecast(a);out.push(["bad",`<b>${esc(a.name)} à découvert</b> : ${eur(a.balance)}.${f&&f.end<0?"":whyBox(a)}`])}}
  // hausses de prix vs 6 mois avant
  const refK=Object.keys(S.months).filter(k=>k<=shiftM(md.k,-4)&&S.months[k].items).sort().pop();
  if(refK&&md.source==="live"){const ref=S.months[refK].items||[];const ups=[];
    for(const r of S.recurring){if(!r.active||r.variable)continue;const key=r.payer==="commun"?"c":r.payer==="juliette"?"j":"q";
      const o=ref.find(i=>norm(i.name)===norm(r.name)&&i[key]>0);if(o&&r.amount>o[key]+.5)ups.push(`${esc(r.name)} ${eur(o[key])} → ${eur(r.amount)}`)}
    if(ups.length)out.push(["warn",`<b>Hausses depuis ${mLabel(refK).toLowerCase()}</b> : ${ups.join(" · ")}.`])}
  return out;
}

/* ---------- rendu ---------- */
const main=document.getElementById("main");
function syncNav(){const more=["verif","fixes","comptes","historique","import","banques","credits","reglages"].includes(S.view);
  document.querySelectorAll(".bnav button").forEach(b=>b.setAttribute("aria-current",(b.dataset.b===S.view||(b.dataset.b==="more"&&more))?"page":"false"));
  document.getElementById("sheet").hidden=!S.more;document.querySelectorAll(".sheet button").forEach(b=>b.setAttribute("aria-current",b.dataset.b===S.view?"page":"false"))}
document.addEventListener("toggle",e=>{const d=e.target;if(d.dataset&&d.dataset.dk){S.openDet=S.openDet||new Set();d.open?S.openDet.add(d.dataset.dk):S.openDet.delete(d.dataset.dk);return}if(d.dataset&&d.dataset.og){S.openGoal=d.open?d.dataset.og:(S.openGoal===d.dataset.og?null:S.openGoal);return}if(d.classList&&d.classList.contains("rowctl")){if(d.open)S.openCtl=d.dataset.ctl;else if(S.openCtl===d.dataset.ctl)S.openCtl=null}},true);
document.addEventListener("click",e=>{const b=e.target.closest("[data-b]");if(b){if(b.dataset.b==="more"){S.more=!S.more;syncNav();return}
  S.view=b.dataset.b;S.more=false;try{sessionStorage.setItem("bf.view",S.view)}catch(_){}render();window.scrollTo(0,0);return}
  if(S.more&&e.target.id==="sheet"){S.more=false;syncNav()}});
function render(){
  planCache.clear();clearTimeout(render.seen);render.seen=setTimeout(autoSeenLate,800);
  syncNav();
  document.getElementById("monthLbl").textContent=mLabel(S.month);
  document.querySelectorAll("nav.tabs button").forEach(b=>b.setAttribute("aria-selected",b.dataset.v===S.view));
  const f={verif:vVerif,apercu:vApercu,plan:vPlan,analyse:vAnalyse,prev:vPrev,import:vImport,banques:vBanques,fixes:vFixes,depenses:vDepenses,comptes:vComptes,historique:vHisto,credits:vCredits,reglages:vReglages}[S.view]||vApercu;
  main.innerHTML=`<section class="view">${firstRun()}${f()}</section>`;
  if(S.view==="historique")drawChart();
  if(S.view==="analyse")updGoalMax();
}
function personCard(p,name,rev,part,reste,fixP,comm,varP,color,cs){
  const pct=rev?Math.max(0,Math.min(100,part/rev*100)):0;
  const state=reste<0?"bad":rev&&reste<rev*.1?"warn":"good";
  const word={bad:"Dans le rouge",warn:"Serré",good:"OK"}[state];
  return `<div class="person" style="--pc:${color}">
    <div class="head"><h2>${name}</h2><span class="pill ${state}">${word}</span></div>
    <div><div class="label">Reste à vivre</div><div class="big">${eur(reste)}</div></div>
    <div class="bar" title="Part des revenus déjà engagée"><i style="width:${pct}%;background:${color}"></i></div>
    <div class="rows small">
      <div class="row"><span class="muted">Revenus</span><span class="amt">${eur(rev)}</span></div>
      <div class="row"><span class="muted">Part des charges communes</span><span class="amt">${comm?"−":""}${eur(comm)}</span></div>
      <div class="row"><span class="muted">Charges perso</span><span class="amt">${fixP?"−":""}${eur(fixP)}</span></div>
      <div class="row"><span class="muted">Dépenses courantes <span class="small">(hors prévisionnel)</span></span><span class="amt">${varP?"−":""}${eur(varP)}</span></div>
      ${cs&&cs[p]>=1?`<div class="row small muted" style="padding-left:12px"><span>dont carte différée (achats de ${MN[+cs.m.slice(5)-1].toLowerCase()}, prélevés ce mois-ci)</span><span class="amt">${eur(cs[p])}</span></div>`:""}
    </div></div>`}
function vApercu(){
  const md=monthData(S.month), sq=S.settings.splitQ??.5;
  const cats=byCat(md), tot=cats.reduce((a,c)=>a+c[1],0)||1;
  const al=alerts(md);
  const fixTot=md.fix.c+md.fix.j+md.fix.q, varTot=md.v.c+md.v.j+md.v.q;
  const balances=S.accounts.filter(a=>a.balance!=null);
  const sumBal=balances.reduce((t,b)=>t+realBal(b),0),pendT=balances.reduce((t,b)=>t+cardPending(b).tot,0);
  const sub=md.items.filter(i=>i.cat==="Abonnements").reduce((a,i)=>a+i.c+i.j+i.q,0);
  const debt=md.items.filter(i=>i.cat==="Crédits & dettes").reduce((a,i)=>a+i.c+i.j+i.q,0);
  return `
  ${md.source==="snapshot"?`<div class="notice small">Mois clôturé : chiffres repris de ton tableau ${esc(S.months[S.month].source||"")}.</div>`:""}
  <div class="kpis">
    <div class="kpi"><span class="label">${PRIV()?"Mes revenus":"Revenus du foyer"}</span><span class="v">${eur(PRIV()?md.rev[MYW()]:md.rev.q+md.rev.j,0)}</span></div>
    <div class="kpi"><span class="label">Charges fixes</span><span class="v">${eur(fixTot,0)}</span><span class="small muted">dont ${eur(md.fix.c,0)} en commun</span></div>
    <div class="kpi"><span class="label">Dépenses courantes</span><span class="v">${eur(varTot,0)}</span><span class="small muted">${md.exp.length} opération${md.exp.length>1?"s":""}</span></div>
    <div class="kpi"><span class="label">Solde des comptes</span><span class="v">${balances.length?eur(sumBal,0):"—"}</span><span class="small muted">${balances.length}/${S.accounts.length} comptes renseignés${pendT>=1?` · achats carte différée déjà déduits (${eur(pendT,0)})`:""}</span></div>
  </div>
  <div class="people">
    ${seeW("q")?personCard("q","Quentin",md.rev.q,md.partQ,md.resteQ,md.fix.q,md.shQ+md.v.c*sq,md.v.q,"var(--q)",md.cardSh):""}
    ${seeW("j")?personCard("j","Juliette",md.rev.j,md.partJ,md.resteJ,md.fix.j,md.shJ+md.v.c*(1-sq),md.v.j,"var(--j)",md.cardSh):""}
  </div>
  <div class="card"><div class="head"><h2>Analyse</h2>${al.length?`<span class="pill ${al.some(a=>a[0]==="bad")?"bad":"warn"}">${al.length} point${al.length>1?"s":""} d'attention</span>`:`<span class="pill good">Rien à signaler</span>`}</div>
    <div class="alerts" style="margin-top:12px">
      ${S.month===CUR?amexAlert():""}
      ${(()=>{const rk=(t,h)=>t==="bad"||/<b>Accord /.test(h)?0:t==="warn"||/data-incset/.test(h)?1:2,srt=al.map((x,i)=>[x,i]).sort((x,y)=>rk(x[0][0],x[0][1])-rk(y[0][0],y[0][1])||x[1]-y[1]).map(x=>x[0]);
        const show=srt.slice(0,Math.max(3,srt.filter(y=>rk(y[0],y[1])===0).length)),more=srt.length-show.length;
        return show.map(([t,h,c])=>alertHtml(md,t,h,c)).join("")+(more>0?`<button class="btn small" data-b="verif" style="justify-self:start">Voir les ${more} autre${more>1?"s":""} point${more>1?"s":""} à vérifier ›</button>`:"")})()}
      ${detAlert("sub",'accent',`<b>Abonnements</b> : ${eur(sub)} par mois, soit ${eur(sub*12,0)} par an.`,opRows(itemOps(md,i=>i.cat==="Abonnements"),"/mois"))}
      ${detAlert("debt",'accent',`<b>Crédits et paiements fractionnés</b> : ${eur(debt)} ce mois-ci, ${Math.round(debt/((md.rev.q+md.rev.j)||1)*100)} % des revenus du foyer.`,opRows(itemOps(md,i=>i.cat==="Crédits & dettes")))}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" data-go="analyse">Où réduire et objectifs d'épargne ›</button><button class="btn" data-go="credits">Crédits &amp; paiements en plusieurs fois ›</button></div></div>
  <div class="grid2">
    <div class="card"><h2>Où part l'argent</h2><p class="small muted" style="margin:4px 0 14px">Charges fixes et dépenses courantes de ${mLabel(S.month).toLowerCase()}. Touche une catégorie pour voir le détail.</p>
      <div class="catbars">${cats.map(([c,v])=>`<details class="pdet" ${dk("cat:"+c)}><summary class="catbar"><span>${esc(c)}</span><span class="amt small">${eur(v)} <span class="muted">· ${Math.round(v/tot*100)} %</span></span><div class="bar"><i style="width:${v/cats[0][1]*100}%;background:var(--accent)"></i></div></summary>${catDetail(md,c)}</details>`).join("")||`<div class="empty">Aucune charge ce mois-ci.</div>`}</div></div>
    <div class="card"><h2>Revenus du mois</h2><p class="small muted" style="margin:4px 0 14px">Ajuste si un salaire change (prime, heures sup, etc.).</p>
      <form class="form" id="revForm">
        ${seeW("q")?"":"<!--"}<label>Quentin<input id="revQ" type="number" step="0.01" inputmode="decimal" placeholder="à saisir" value="${revSet(md.k,"q")?md.rev.q:""}"></label>${seeW("q")?"":"-->"}
        ${seeW("j")?"":"<!--"}<label>Juliette<input id="revJ" type="number" step="0.01" inputmode="decimal" placeholder="à saisir" value="${revSet(md.k,"j")?md.rev.j:""}"></label>${seeW("j")?"":"-->"}
        <button class="btn primary" type="submit">Enregistrer</button>
        ${(()=>{const pk=shiftM(md.k,-1),miss=["q","j"].filter(seeW).some(W=>!revSet(md.k,W)),has=["q","j"].filter(seeW).some(W=>revSet(pk,W));
          return miss&&has?`<button class="btn" type="button" id="revPrev" data-q="${revSet(pk,"q")?revFor(pk,"q"):""}" data-j="${revSet(pk,"j")?revFor(pk,"j"):""}" style="grid-column:1/-1">Reprendre ${mLabel(pk).toLowerCase()} : ${[["q","Quentin"],["j","Juliette"]].filter(([W])=>revSet(pk,W)).map(([W,n])=>`${n} ${eur(revFor(pk,W),0)}`).join(", ")}</button>`:""})()}
      </form>
      <p class="small muted" style="margin:14px 0 0">Le mois se clôture tout seul au début du mois suivant : ses charges fixes sont alors figées dans l'historique.</p></div>
  </div>`;
}
function vFixes(){
  const md=monthData(S.month);
  const groups=PRIV()?["commun",S.me||"quentin"]:["commun","quentin","juliette"];
  const f=groups.includes(S.payFilter)?S.payFilter:"tous";
  const list=S.recurring.filter(r=>!finished(r)).sort((a,b)=>(a.order||0)-(b.order||0));
  const accOpts=v=>`<option value="">—</option>`+S.accounts.map(a=>`<option value="${a.id}" ${a.id===v?"selected":""}>${esc(a.name)}</option>`).join("");
  const tot=p=>S.recurring.filter(r=>r.active&&r.payer===p).reduce((a,r)=>a+(+r.amount||0),0);
  return `${orphBox()}
  <div class="kpis">${groups.map(g=>`<div class="kpi"><span class="label">${PAYERS[g]}</span><span class="v">${eur(tot(g))}</span><span class="small muted">${S.recurring.filter(r=>r.active&&r.payer===g).length} charges actives</span></div>`).join("")}</div>
  <div class="card">
    <div class="head"><h2>Charges récurrentes</h2>
      <div class="seg" role="group" aria-label="Filtrer">${["tous",...groups].map(g=>`<button data-pf="${g}" aria-pressed="${f===g}">${g==="tous"?"Toutes":PAYERS[g]}</button>`).join("")}</div></div>
    <p class="small muted" style="margin:6px 0 12px">Modifie un montant directement : il s'applique au mois en cours et aux suivants, et remplace les montants saisis mois par mois dans le Prévisionnel. Les lignes « variable » changent chaque mois (PayPal, garage…). Le compte et le jour de prélèvement servent au plan de virements.</p>
    <div class="tablebox"><table class="rt rt-fix">
      <thead><tr><th>Charge</th><th>Payé par</th><th>Catégorie</th><th>Compte</th><th>Jour</th><th>Durée</th><th class="r">Montant</th><th>Active</th><th></th></tr></thead>
      <tbody>${list.filter(r=>f==="tous"||r.payer===f).map(r=>`<tr class="${r.active?"":"off"}${r.payer==="juliette"?" jrow":""}" data-id="${r.id}">
        <td class="a-name"><input data-f="name" value="${esc(r.name)}" aria-label="Nom de la charge" style="font-weight:600;min-width:150px;width:100%;padding:5px 8px">${chargePill(r)}${r.from&&!r.until&&r.from>CUR?` <span class="pill q">dès ${SH[+r.from.slice(5)-1]} ${r.from.slice(2,4)}</span>`:""}${r.variable?` <span class="pill warn">variable</span>`:""}${r.budget?` <span class="pill c">enveloppe</span>`:""}</td>
        <td class="a-payer"><span class="pill ${r.payer==="commun"?"c":r.payer==="quentin"?"q":"j"}">${PAYERS[r.payer]}</span></td>
        <td class="a-cat"><select data-f="cat" aria-label="Catégorie">${CATS.map(c=>`<option ${c===r.cat?"selected":""}>${c}</option>`).join("")}</select></td>
        <td class="a-acc"><select data-f="account" aria-label="Compte">${accOpts(r.account)}</select></td>
        <td class="a-day">${r.budget?`<span class="small muted">au fil du mois</span>`:`<input class="inl" style="width:58px" data-f="day" type="number" min="1" max="31" inputmode="numeric" placeholder="—" value="${r.day||""}" aria-label="Jour de prélèvement ${esc(r.name)}"><span class="mob small muted"> du mois</span>`}</td>
        <td class="a-dur"><div class="durbox"><select class="accsel" data-kind="${r.id}" aria-label="Type de ${esc(r.name)}"><option value="p">Prélèvement</option><option value="b" ${r.budget?"selected":""}>Achats du mois (enveloppe)</option></select></div>${r.budget?"":freqSel(r)}${durSelect(r)}${durInfo(r)} ${freqInfo(r)}</td>
        <td class="amt a-amt"><input class="inl" data-f="amount" type="number" step="0.01" inputmode="decimal" value="${r.amount}" aria-label="Montant ${esc(r.name)}"></td>
        <td class="a-act"><label class="mob small muted">Active </label><input type="checkbox" data-f="active" ${r.active?"checked":""} aria-label="Active"></td>
        <td class="a-del">${delBtn(`data-del="${r.id}"`,"d:"+r.id,"Supprimer "+r.name)}</td></tr>`).join("")}</tbody>
    </table></div>
    ${(()=>{const done=S.recurring.filter(r=>finished(r)&&(f==="tous"||r.payer===f)).sort((a,b)=>b.until.localeCompare(a.until));if(!done.length)return "";
      return `<details style="margin-top:12px"><summary class="small"><b>Terminées (${done.length})</b> <span class="muted">· dernière échéance passée, plus comptées dans les mois suivants</span></summary>
      <div class="rows small" style="margin-top:8px">${done.map(r=>`<div class="row"><span><b>${esc(r.name)}</b> <span class="pill ${r.payer==="commun"?"c":r.payer==="quentin"?"q":"j"}">${PAYERS[r.payer]}</span><div class="muted">${eur(+r.amount||0)} · dernière en ${mLabel(r.until).toLowerCase()}</div></span><button class="btn small ghost" data-unend="${esc(r.id)}">Reprendre</button></div>`).join("")}</div></details>`})()}
    ${S.recurring.length?"":`<div class="empty">Tes charges récurrentes apparaîtront ici. Ajoute la première ci-dessous.</div>`}
  </div>
  <div class="card"><h2>Ajouter une charge</h2>
    <form class="form" id="recForm" style="margin-top:12px">
      <label>Nom<input id="rName" required placeholder="Netflix"></label>
      <label>Montant<input id="rAmt" type="number" step="0.01" inputmode="decimal" required></label>
      <label>Payé par<select id="rPayer">${groups.map(g=>`<option value="${g}">${PAYERS[g]}</option>`).join("")}</select></label>
      <label>Catégorie<select id="rCat">${CATS.map(c=>`<option>${c}</option>`).join("")}</select></label>
      <label>Compte<select id="rAcc">${accOpts("")}</select></label>
      <label>Jour du prélèvement<input id="rDay" type="number" min="1" max="31" inputmode="numeric" placeholder="ex. 28"></label>
      <label>Fréquence<select id="rFreq">${FREQS.map(([v,l])=>`<option value="${v}">${l}</option>`).join("")}</select></label>
      <label>Prochain paiement <span class="small">(si pas tous les mois)</span><input id="rAnchor" type="month" value="${baseM()}"></label>
      ${durFormFields("rDur")}
      <label>1re échéance <span class="small">(si durée totale)</span><input id="rFrom" type="month" value="${CUR}"></label>
      <button class="btn primary" type="submit">Ajouter</button>
    </form></div>`;
}
function vDepenses(){
  const md=monthData(S.month);
  const ef=S.expFilter||"tous";
  const exp=S.expenses.filter(e=>e.month===S.month).filter(e=>ef==="tous"||e.payer===ef).sort((a,b)=>b.date.localeCompare(a.date));
  const accName=id=>(S.accounts.find(a=>a.id===id)||{}).name||"—";
  const today=S.month===CUR?now.toISOString().slice(0,10):`${S.month}-01`;
  const b=S.settings.budgets||{};
  const im=S.import;
  // carte à débit différé : ses achats et à qui ils sont, en tête des dépenses
  return `${S.month>=CUR?vCarte():""}
  <div class="card"><div class="head"><h2>Nouvelle dépense</h2><button class="btn" data-go="import">Importer des relevés</button></div>
    <form class="form" id="expForm" style="margin-top:12px">
      <label>Montant<input id="eAmt" type="number" step="0.01" inputmode="decimal" required placeholder="0,00"></label>
      <label>Libellé<input id="eLbl" required placeholder="Carrefour"></label>
      <label>Catégorie<select id="eCat">${CATS.map(c=>`<option ${c==="Courses"?"selected":""}>${c}</option>`).join("")}</select></label>
      <label>Payé par<select id="ePayer">${["quentin","juliette","commun"].filter(w=>!PRIV()||w!==OTHER()).map(w=>`<option value="${w}" ${(S.me||"quentin")===w?"selected":""}>${PAYERS[w]}</option>`).join("")}</select></label>
      <label>Compte<select id="eAcc">${S.accounts.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></label>
      <label>Date<input id="eDate" type="date" value="${today}"></label>
      <button class="btn primary" type="submit">Ajouter</button>
    </form></div>
  ${Object.keys(b).length?`<div class="card"><h2>Budgets</h2><div class="catbars" style="margin-top:12px">${Object.entries(b).map(([c,v])=>{const s=S.expenses.filter(e=>e.month===md.k&&!e.internal&&e.cat===c).reduce((a,e)=>a+(+e.amount||0),0);const p=v?s/v:0;
    return `<div class="catbar"><span>${esc(c)}</span><span class="amt small">${eur(s)} / ${eur(v,0)}</span><div class="bar"><i style="width:${Math.min(100,p*100)}%;background:var(--${p>1?"bad":p>.8?"warn":"good"})"></i></div></div>`}).join("")}</div>
    <form class="form" id="budForm" style="margin-top:14px"><label>Catégorie<select id="bCat">${CATS.map(c=>`<option>${c}</option>`).join("")}</select></label><label>Budget mensuel<input id="bAmt" type="number" step="1" inputmode="decimal" placeholder="0 pour retirer"></label><button class="btn" type="submit">Définir</button></form></div>`:""}
  ${im?importPreview():""}
  <div class="card"><div class="head"><h2>${mLabel(S.month)}</h2>
    <div class="seg" role="group" aria-label="Payé par">${["tous","quentin","juliette","commun"].filter(w=>!PRIV()||w!==OTHER()).map(g=>`<button data-ef="${g}" aria-pressed="${ef===g}">${g==="tous"?"Tous":PAYERS[g]}</button>`).join("")}</div>
    <span class="amt">${eur(exp.filter(e=>!e.internal).reduce((s,e)=>s+(+e.amount||0),0))}</span></div>
    ${exp.length?`<div class="tablebox" style="margin-top:10px"><table class="rt rt-exp"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Payé par</th><th>Compte</th><th class="r">Montant</th><th></th></tr></thead><tbody>
    ${exp.map(e=>`<tr class="${e.internal?"off":""}${e.payer==="juliette"?" jrow":""}"><td class="num small a-date">${e.date.slice(8,10)}/${e.date.slice(5,7)}</td><td class="a-label">${esc(e.label)}${e.coveredBy?` <span class="pill c">compté dans : ${esc(e.coveredBy)}</span>`:e.internal?` <span class="pill">virement interne</span>`:""}</td><td class="small a-cat">${e.internal?`<span class="muted">${esc(e.cat)}</span>`:`<select class="accsel" data-ecat="${e.id}" aria-label="Catégorie de ${esc(e.label)}">${CATS.map(c=>`<option ${c===e.cat?"selected":""}>${c}</option>`).join("")}</select>`}</td><td class="a-payer">${payerSel(e)}</td><td class="small muted a-acc">${esc(accName(e.account))}</td><td class="amt a-amt">${eur(e.amount)}</td><td class="a-del">${delBtn(`data-dexp="${e.id}"`,"e:"+e.id,"Supprimer "+e.label)}</td></tr>`).join("")}
    </tbody></table></div>`:`<div class="empty" style="margin-top:10px">Aucune dépense en ${mLabel(S.month).toLowerCase()}. Ajoute-en une au-dessus, ou importe un relevé depuis l'onglet Comptes.</div>`}
  </div>`;
}
const ownerOf=a=>a.owner||(a.kind==="joint"?"commun":"quentin");
// à qui est une dépense : modifiable partout. Sur son propre compte, on peut l'attribuer à l'autre (elle reste visible par les deux)
function payerSel(e,attr){const acc=S.accounts.find(a=>a.id===e.account),mine=!PRIV()||!acc||ownerOf(acc)===S.me||ownerOf(acc)==="commun";
  const opts=["quentin","juliette","commun"].filter(w=>!PRIV()||mine||w!==OTHER()||e.payer===w);
  return `<select class="accsel paysel ${e.payer==="commun"?"c":e.payer==="juliette"?"j":"q"}" ${attr||`data-epay="${esc(e.id)}"`} aria-label="À qui est ${esc(e.label)}">${opts.map(w=>`<option value="${w}" ${e.payer===w?"selected":""}>${w==="commun"?"Commun":PAYERS[w]}</option>`).join("")}</select>`}
function bankBadge(b){return b==="Crédit Agricole"?`<span class="bank ca">CA</span>`:b==="Boursorama"?`<span class="bank bo">BO</span>`:`<span class="bank re">R</span>`}
// solde prévu en fin de mois civil : solde connu ce mois-ci moins les prélèvements encore à passer (plan de virements)
// carte à débit différé : son « solde » est l'encours des achats, prélevé ensuite sur le compte : pas de prévision de découvert
// carte à débit différé : la banque ne donne souvent les achats qu'une fois prélevés.
// On garde les achats en attente (encours) et le montant de chaque prélèvement de la carte (debits), sur la fiche du compte.
async function keepCardInfo(a,ops,pending,lid){const deb={...(a.debits||{})};
  let dd=a.debitDay||null;for(const o of ops)if(o.amount<0&&DEBIT_RE.test(norm(o.label||""))){deb[o.date.slice(0,7)]=Math.round(-o.amount*100)/100;dd=+o.date.slice(8)}
  const enc=Array.isArray(pending)?pending.filter(o=>o.amount<0).map(o=>({date:o.date,label:o.label,amount:Math.round(-o.amount*100)/100})):null;
  // la carte et le compte sont deux liaisons pour la même fiche : chacune garde ses achats en attente
  const up={debits:deb,...(dd?{debitDay:dd}:{})};if(enc)Object.assign(up,{encoursBy:{[lid||"x"]:enc},encoursAt:new Date().toISOString()});
  try{await S.db.doc("accounts/"+a.id).update(up)}catch(_){}}
const carried=new Set();function carryPayer(e,w){if(carried.has(e.id)||!S.db)return;carried.add(e.id);setTimeout(()=>S.db.doc("expenses/"+e.id).update({payer:w,payerAuto:false,payerSet:true}).catch(()=>{}),0)}
// tous les achats d'une carte différée : ceux enregistrés, les achats en attente pas encore enregistrés, et ce qui manque au relevé
function cardOps(a){const A=e=>+e.amount||0;
  const L=S.expenses.filter(e=>e.account===a.id&&e.date&&!e.internal&&!e.amex&&!(e.credit&&e.planned)&&!DEBIT_RE.test(norm(e.label||"")));
  const near=(e,o)=>Math.abs(A(e)-o.amount)<0.01&&Math.abs(new Date(e.date)-new Date(o.date))<=8*864e5;
  const lk=o=>norm(String(o.label||"").split("\\")[0]).replace(/^(carte|cb|paiement)\s+/,"").slice(0,10);
  const ek0=o=>(o.date+"|"+o.amount+"|"+norm(o.label||"").slice(0,24)).replace(/[.§~$#\[\]/]/g,"_"),ep0=a.encPayer||{};
  // même achat vu par deux liaisons (carte et compte) : dates à un ou deux jours près (date d'achat / date de valeur), même montant, même début de libellé
  const raw=[...(a.encours||[]).map(o=>({...o,src:"_"})),...Object.entries(a.encoursBy||{}).flatMap(([id,l])=>(l||[]).map(o=>({...o,src:id})))],pend=[];
  const dd=(x,y)=>Math.abs(new Date(String(x).slice(0,10))-new Date(String(y).slice(0,10)))/864e5;
  // le prélèvement mensuel de la carte peut arriver « en attente » sous un libellé inconnu : ce n'est pas un achat
  const monthSum=m=>L.filter(e=>String(e.date).slice(0,7)===m).reduce((t,e)=>t+A(e),0)+raw.filter(x=>String(x.date).slice(0,7)===m).reduce((t,x)=>t+(+x.amount||0),0);
  const isDebit=o=>{if(DEBIT_RE.test(norm(o.label||"")))return true;const v=+o.amount||0;if(v<300)return false;const m=String(o.date).slice(0,7);
    return [shiftM(m,-1),m].some(pm=>{const t=monthSum(pm)-(pm===m?v:0);return t>0&&Math.abs(v-t)/t<0.12})||(a.debits&&Object.values(a.debits).some(d=>Math.abs(v-d)<1))};
  for(const o0 of raw){if(isDebit(o0))continue;const o={...o0,date:String(o0.date).slice(0,10),amount:+o0.amount};
    const same=pend.find(x=>!x.srcs.includes(o.src)&&dd(x.date,o.date)<=3&&Math.abs(x.amount-o.amount)<0.005&&lk(x.orig)===lk(o));
    if(same){same.srcs.push(o.src);same.keys.push(ek0(o0));continue}
    pend.push({...o,orig:o0,srcs:[o.src],keys:[ek0(o0)],label:String(o.label||"").split("\\")[0].trim()||o.label})}
  // le choix « à qui » reste attaché à l'opération, quel que soit le libellé (carte ou compte) sous lequel il a été fait
  const ek=o=>o.keys?o.keys[0]:ek0(o),ep=new Proxy(ep0,{get:(t,k)=>{if(t[k])return t[k];const p=pend.find(x=>x.keys&&x.keys[0]===k);return p?p.keys.map(x=>t[x]).find(Boolean):undefined}});
  const used=new Set(),enc=pend.filter(o=>{const m=L.find(e=>!used.has(e)&&near(e,o));if(m){used.add(m);const w=ep[ek(o)];if(w&&m.payer!==w&&!m.payerSet)carryPayer(m,w);return false}return true}).map((o,i)=>{const c=classify(a,o.date,o.label,"",o.amount);return{id:"enc"+i,key:ek(o),date:o.date,month:o.date.slice(0,7),label:o.label,amount:o.amount,cat:c.cat||"Autres",payer:ep[ek(o)]||payRules()[mKey(o.label)]||(c.cat==="Courses"?"commun":ownerOf(a)==="commun"?"commun":ownerOf(a)),account:a.id,pending:true}});
  const all=L.concat(enc);
  for(const[dm,D]of Object.entries(a.debits||{})){const pm=shiftM(dm,-1),got=all.filter(e=>e.date.slice(0,7)===pm).reduce((t,e)=>t+A(e),0);
    if(D-got>=5)all.push({id:"gap"+pm,date:pm+"-28",month:pm,label:"Achats sans détail (d'après le prélèvement de la carte)",amount:Math.round((D-got)*100)/100,cat:"Sans détail",payer:ownerOf(a)==="commun"?"commun":ownerOf(a),account:a.id,nodetail:true})}
  return all}
// carte à débit différé : achats déjà faits mais pas encore prélevés (le solde de la banque ne les compte pas)
const DEBIT_RE=/relev\w* diff|debit diff|carte diff|cb diff|differe carte|releve carte|prlv carte|facture carte|debit mensuel carte/;
function cardPending(a){if(!a.deferredCard)return{prev:0,cur:0,tot:0};const pk=shiftM(CUR,-1),A=e=>+e.amount||0;
  const L=cardOps(a);
  const debited=!!(a.debits&&a.debits[CUR])||S.expenses.some(e=>e.account===a.id&&e.date&&e.date.slice(0,7)===CUR&&DEBIT_RE.test(norm(e.label||"")))||(a.updatedAt&&String(a.updatedAt).slice(0,7)===CUR&&a.debitedAt&&String(a.debitedAt).slice(0,7)===CUR);
  // pas encore vu ce mois-ci : il reste à venir seulement si on connaît le jour habituel du prélèvement et qu'il n'est pas passé
  const later=a.debitDay?now.getDate()<=+a.debitDay+2:false;
  const prev=debited||!later||(a.deferredUntil&&pk>=a.deferredUntil)?0:L.filter(e=>e.date.slice(0,7)===pk).reduce((t,e)=>t+A(e),0),cur=L.filter(e=>e.date.slice(0,7)===CUR).reduce((t,e)=>t+A(e),0);
  return{prev,cur,tot:prev+cur}}
const realBal=a=>a.balance==null?null:+a.balance-cardPending(a).tot;
function forecast(a){if(a.deferredCard&&a.balance!=null&&a.updatedAt&&String(a.updatedAt).slice(0,7)===CUR){const p=cardPending(a),x=plan(CUR,{full:false}).accs.find(y=>y.a.id===a.id);
    const up=(x?x.ch.filter(c=>!c.done&&c.id!=="carte"&&!(S.recurring.find(r=>r.id===c.id)||{}).budget):[]).concat(p.prev>=1?[{name:`Carte (achats de ${MN[+shiftM(CUR,-1).slice(5)-1].toLowerCase()})`,amt:p.prev,day:null}]:[]);
    return{end:+a.balance-up.reduce((t,c)=>t+c.amt,0),up,card:p}}
  if(a.deferredCard||a.balance==null||!a.updatedAt||String(a.updatedAt).slice(0,7)!==CUR)return null;const x=plan(CUR,{full:false}).accs.find(y=>y.a.id===a.id);if(!x||!x.useBal)return null;
  const up=x.ch.filter(c=>!c.done);return{end:+a.balance-up.reduce((s,c)=>s+c.amt,0),up}}
// pourquoi ce compte est (ou sera) à découvert : ce qui est sorti en plus de ce que le plan prévoyait
function overdraftWhy(a){const k=CUR,out=[],nm=id=>(S.recurring.find(r=>r.id===id)||{}).name||"?";
  const exp=S.expenses.filter(e=>e.account===a.id&&e.date&&e.date.slice(0,7)===k);
  const v=exp.filter(isBuy);const vt=v.reduce((s,e)=>s+(+e.amount||0),0);
  if(vt>=1){const top=Object.entries(v.reduce((m,e)=>{const c=e.cat||"Autres";m[c]=(m[c]||0)+(+e.amount||0);return m},{})).sort((x,y)=>y[1]-x[1]).slice(0,3);
    out.push({t:`Dépenses du quotidien payées avec ce compte (${top.map(([c,x])=>`${esc(c)} ${eur(x,0)}`).join(", ")}) : le plan ne fait venir que l'argent des charges fixes et ${eur(+(S.settings.margin??50),0)} de marge.`,a:vt,fix:"spend"})}
  const paid=Object.entries(paidIn(k)).filter(([,p])=>p.acc===a.id);
  const moved=paid.filter(([id])=>{const r=S.recurring.find(x=>x.id===id);return r&&r.account&&r.account!==a.id});
  if(moved.length)out.push({t:`Charges prévues sur un autre compte mais prélevées ici : ${moved.map(([id,p])=>`${esc(nm(id))} ${eur(p.a,0)}`).join(", ")}.`,a:moved.reduce((s,[,p])=>s+p.a,0),fix:"moved"});
  const more=paid.map(([id,p])=>{const r=S.recurring.find(x=>x.id===id);const due=r?amtFor(r,k):0;return[id,p.a-due,r]}).filter(([,d,r])=>r&&!r.variable&&d>0.5&&r.account===a.id);
  if(more.length)out.push({t:`Charges plus chères que prévu : ${more.map(([id,d])=>`${esc(nm(id))} +${eur(d,0)}`).join(", ")}.`,a:more.reduce((s,[,d])=>s+d,0),fix:"more"});
  const cr=exp.filter(e=>e.credit&&!e.planned);if(cr.length)out.push({t:`Échéances qui ne sont pas dans tes charges : ${cr.map(e=>`${esc(merchant(e.label))} ${eur(+e.amount,0)}`).join(", ")}.`,a:cr.reduce((s,e)=>s+(+e.amount||0),0),fix:"credits"});
  const bm=baseM(),miss=["q","j"].filter(W=>seeW(W)&&!revSet(shiftM(k,0),W)&&(ownerOf(a)==="commun"||(ownerOf(a)==="juliette")===(W==="j")));
  if(!out.some(x=>x.a>=1)){const pa=plan(CUR).accs.find(x=>x.a.id===a.id);if(pa&&pa.toSend>0)out.push({t:`Le Plan de ${mLabel(CUR).toLowerCase()} prévoyait d'y virer ${eur(pa.toSend,0)} : vérifie que ce virement a été fait en entier, et à temps (avant les prélèvements).`,a:0,fix:"send"})}
  if(miss.length)out.push({t:`Revenu de ${mLabel(k).toLowerCase()} pas saisi : sans lui, le plan de virements ne peut pas être juste.`,a:0,fix:"rev"});
  return out}
function whyBox(a){const w=overdraftWhy(a);const sum=w.reduce((s,x)=>s+x.a,0);
  return `<details class="why"><summary>Pourquoi ?</summary><div class="rows small" style="margin-top:6px">${w.length?w.map(x=>`<div>• ${x.t}${x.a>=1?` <b class="amt">${eur(x.a,0)}</b>`:""}</div>`).join(""):`<div>Rien d'anormal vu ce mois-ci sur ce compte : le virement prévu dans le Plan n'a sans doute pas été fait en entier, ou un prélèvement n'a pas été importé.</div>`}
    ${sum>=1?`<div class="muted">Au total ${eur(sum,0)} sont sortis de ce compte en plus de ce que le Plan prévoyait.</div>`:""}
    <div><button class="btn small" data-go="analyse">Comment l'éviter</button></div></div></details>`}
// un vrai achat (pas un virement entre comptes, ni le remboursement d'une carte à débit différé)
const NOT_BUY=/^(vir|virement|transfer|transfert|to|envoi|payment|paiement a|paiement vers|retrait|exchanged)\b|american express|\bamex\b|boursorama|boursobank|revolut|carte ultim|card balance|top.?up|rechargement/;
const isBuy=e=>!e.internal&&!e.amex&&!e.credit&&!/^(Virements|Épargne|Crédits & dettes)$/.test(e.cat||"")&&!NOT_BUY.test(norm(e.label||""))&&!ownRe().test(norm(e.label||""));
const hasCharges=a=>S.recurring.some(r=>r.active&&!r.budget&&r.account===a.id);
// marge conseillée : ce qui part en plus des charges, en moyenne, sur les comptes à découvert ces 3 derniers mois
function marginAdvice(){const ms=[1,2,3].map(i=>shiftM(CUR,-i)),accs=S.accounts.filter(a=>!a.deferredCard&&!a.notDaily&&hasCharges(a)&&(!PRIV()||ownerOf(a)===S.me||ownerOf(a)==="commun"));
  let worst=0;for(const a of accs){const per=ms.map(k=>S.expenses.filter(e=>e.account===a.id&&e.month===k&&isBuy(e)).reduce((s,e)=>s+(+e.amount||0),0));const avg=per.reduce((s,x)=>s+x,0)/ms.length;worst=Math.max(worst,avg)}
  // au-delà de 300 €, ce n'est plus une marge : ce compte sert au quotidien (conseil n°1)
  return worst>300?0:Math.ceil(worst/10)*10}
// quitter une banque : ce qui passe encore par ce compte, et la marche à suivre
function leaveBox(a){if(PRIV()&&ownerOf(a)!==S.me&&ownerOf(a)!=="commun")return "";
  const rec=S.recurring.filter(r=>r.active&&!r.budget&&r.account===a.id&&!finished(r));
  const seen=new Map();for(const k of[CUR,shiftM(CUR,-1),shiftM(CUR,-2)])for(const[rid,p]of Object.entries(paidIn(k)))if(p.acc===a.id){const r=S.recurring.find(x=>x.id===rid);if(r&&r.account!==a.id)seen.set(rid,r)}
  const lim=shiftM(CUR,-2)+"-01",by={};S.expenses.filter(e=>e.account===a.id&&e.date>=lim&&!e.internal&&!e.amex).forEach(e=>{const k=mKey(e.label);if(k.length>2)(by[k]=by[k]||new Set()).add(e.month)});
  const other=Object.entries(by).filter(([,m])=>m.size>=2).map(([k])=>k).slice(0,8);
  return `<details class="pdet"><summary class="small"><b>Quitter ce compte</b></summary><div class="rows small" style="margin-top:6px">
    <div>${rec.length?`<b>Encore prélevé ici (${rec.length})</b> : ${rec.map(r=>`${esc(r.name)}${r.day?` le ${r.day}`:""}`).join(", ")}.`:"Plus aucune charge fixe rattachée à ce compte."}</div>
    ${seen.size?`<div class="muted">Vu ici alors que la charge est rattachée ailleurs : ${[...seen.values()].map(r=>esc(r.name)).join(", ")}.</div>`:""}
    ${other.length?`<div class="muted">Revient chaque mois sur ce compte, sans être une charge fixe : ${other.map(esc).join(", ")}.</div>`:""}
    <div>1. Demande la <b>mobilité bancaire</b> à la banque d'arrivée (gratuit) : elle prévient elle-même ceux qui prélèvent et ceux qui versent (employeur, CAF, impôts…) sous 22 jours ouvrés, et peut clôturer ce compte pour toi.</div>
    <div>2. Change toi-même ce qu'elle ne voit pas : paiements par carte enregistrés (abonnements, Apple, Amazon, PayPal), et les charges ci-dessus dans l'appli (colonne Compte).</div>
    <div>3. Laisse un peu d'argent dessus 1 à 2 mois, le temps que tout bascule. Après la clôture, la banque doit te prévenir pendant 13 mois si un prélèvement s'y présente encore.</div>
    <div>4. Avant de clôturer : épargne (livrets, PEL), assurances et contrats rattachés à la banque (carte, prévoyance, assurance vie) et crédit en cours. Un crédit ou une assurance se gèrent à part : la clôture du compte ne les arrête pas.</div></div></details>`}
function vComptes(){
  const md=monthData(S.month);
  const fixBy={};S.recurring.filter(r=>r.active&&r.account).forEach(r=>fixBy[r.account]=(fixBy[r.account]||0)+(+r.amount||0));
  return `
  ${[["quentin","Comptes de Quentin"],["juliette","Comptes de Juliette"],["commun","Comptes joints"]].map(([o,t])=>{const list=S.accounts.filter(a=>ownerOf(a)===o).sort((a,b)=>(a.order||0)-(b.order||0));return list.length?`<h2 style="margin-top:4px">${t}</h2><div class="acc-grid">${list.map(a=>`<div class="card acc${ownerOf(a)==="juliette"?" jacc":""}">
    <div class="head"><div style="display:flex;gap:10px;align-items:center">${bankBadge(a.bank)}<div><h3>${esc(a.name)}</h3><div class="small muted">${a.kind==="joint"?"Compte joint":"Compte perso"}${a.salary?" · salaire":""}</div></div></div></div>
    <div><div class="label">Solde</div><div class="bal" style="color:${a.balance<0?"var(--bad)":"inherit"}">${a.balance==null?"—":eur(a.balance)}</div>
    <div class="small muted">${a.updatedAt?"mis à jour le "+new Date(a.updatedAt).toLocaleDateString("fr-FR"):"pas encore renseigné"}</div>
    ${a.deferredCard&&a.balance!=null&&cardPending(a).tot>=1?(p=>`<div class="small" style="margin-top:4px"><span class="muted">Achats carte pas encore prélevés :</span> <span class="amt">${eur(p.tot)}</span>${p.prev>=1?` <span class="muted">(dont ${eur(p.prev,0)} de ${MN[+shiftM(CUR,-1).slice(5)-1].toLowerCase()})</span>`:""}<br><span class="muted">Solde réel, carte comptée :</span> <b class="amt" style="color:var(--${realBal(a)<0?"bad":"good"})">${eur(realBal(a))}</b></div>`)(cardPending(a)):""}</div>
    <div class="small"><span class="muted">Prélèvements fixes rattachés :</span> <span class="amt">${eur(fixBy[a.id]||0)}</span></div>
    ${(()=>{const f=forecast(a);return f?`<div class="small"><span class="muted">Prévu fin ${MN[+CUR.slice(5)-1].toLowerCase()}, après les ${f.up.length} prélèvement${f.up.length>1?"s":""} à venir${a.kind==="joint"?" (hors virements de Quentin et Juliette)":""} :</span> <b class="amt" style="color:var(--${f.end<0?"bad":"good"})">${eur(f.end)}</b></div>`:""})()}
    ${leaveBox(a)}
    <form class="form balForm" data-acc="${a.id}" style="grid-template-columns:1fr auto"><input type="number" step="0.01" inputmode="decimal" placeholder="Nouveau solde" aria-label="Solde ${esc(a.name)}" id="bal-${a.id}"><button class="btn" type="submit">OK</button></form>
  </div>`).join("")}</div>`:""}).join("")||`<div class="empty">Tes comptes apparaîtront ici.</div>`}
  <div class="card"><div class="head"><div><h2>Relevés de compte et de carte</h2><p class="small muted" style="margin:4px 0 0">Importe tes PDF pour mettre à jour les soldes et les dépenses.</p></div><button class="btn primary" data-go="import">Importer des relevés</button></div></div>`;
}
// banques reliées en direct : écran à part (Plus › Banques en direct)
function vBanques(){
  if(!bankOn())return `<div class="empty">La connexion bancaire n'est pas disponible ici.</div>`;
  return `${vBank()}${S.importDone?importDone():""}${S.import?importPreview():""}`}
function vImport(){
  return `<div class="card"><h2>Importer des relevés</h2>
    <p class="small muted" style="margin:6px 0 12px">Choisis un ou plusieurs relevés PDF tels que ta banque les envoie (Boursorama, relevé de carte BoursoBank, Crédit Agricole) ou un export CSV. Tout se fait seul : le compte est reconnu, le solde vérifié, chaque achat classé (en reprenant tes corrections passées), et ce qui est déjà compté est laissé de côté : opérations déjà importées, charges fixes du prévisionnel, virements entre vos comptes, échéances de paiement en plusieurs fois.</p>
    <form class="form" id="impForm">
      <label style="grid-column:1/-1">Relevés (PDF ou CSV)<input id="iFile" class="filein" type="file" multiple accept=".pdf,application/pdf,.csv,text/csv,.txt"></label>
      <label>Compte si non reconnu<select id="iAcc">${S.accounts.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></label>
      <label class="small" style="display:flex;gap:8px;align-items:center;grid-column:1/-1"><input type="checkbox" id="iReview" ${S.reviewImport?"checked":""}> Vérifier chaque opération avant d'importer</label>
    </form>${S.importing?`<p class="small muted" style="margin-top:10px">${S.importing===2?"Import en cours…":"Lecture des relevés…"}</p>`:""}</div>
  ${S.importDone?importDone():""}
  ${S.import?importPreview():""}
  <div class="card"><h3>Où trouver les relevés</h3><div class="rows small" style="margin-top:8px">
    <div><b>Boursorama, BoursoBank, Crédit Agricole</b> : dans l'app ou sur le site de la banque, rubrique des relevés ou des documents. Prends le relevé de compte, et pour une carte à débit différé, le relevé de carte aussi.</div>
    <div><b>Revolut</b> : le PDF n'est pas lu, il faut l'export du relevé au format CSV ou Excel depuis l'app.</div>
    <div class="muted">Sur iPhone, enregistre le PDF dans l'app Fichiers (bouton Partager → Enregistrer dans Fichiers), puis choisis-le ici.</div>
  </div></div>`;
}
function vHisto(){
  const keys=Object.keys(S.months).filter(k=>S.months[k].items&&k<=CUR).sort();
  if(!keys.includes(CUR))keys.push(CUR);keys.sort();
  const rows=keys.map(k=>monthData(k));
  return `<div class="card chart"><div class="head"><h2>Évolution</h2>
    <div class="legend"><span><i style="background:var(--c)"></i>Charges communes</span>${seeW("q")?`<span><i style="background:var(--q)"></i>Reste à vivre Quentin</span>`:""}${seeW("j")?`<span><i style="background:var(--j)"></i>Reste à vivre Juliette</span>`:""}</div></div>
    <div id="chart" style="margin-top:12px"></div></div>
  <div class="card"><h2>Mois par mois</h2><div class="tablebox" style="margin-top:10px"><table class="rt rt-histo">
    <thead><tr><th>Mois</th><th class="r">Communes</th>${seeW("q")?`<th class="r">Total Quentin</th><th class="r">Reste Quentin</th>`:""}${seeW("j")?`<th class="r">Total Juliette</th><th class="r">Reste Juliette</th>`:""}</tr></thead>
    <tbody>${rows.map(r=>`<tr><td>${mLabel(r.k)}${r.k===CUR?` <span class="pill q">en cours</span>`:""}</td><td class="amt" data-l="Charges communes">${eur(r.fix.c)}</td>${seeW("q")?`<td class="amt" data-l="Total Quentin">${eur(r.partQ)}</td><td class="amt" data-l="Reste Quentin" style="color:${r.resteQ<0?"var(--bad)":"inherit"}">${eur(r.resteQ)}</td>`:""}${seeW("j")?`<td class="amt jcol" data-l="Total Juliette">${eur(r.partJ)}</td><td class="amt jcol" data-l="Reste Juliette" style="color:${r.resteJ<0?"var(--bad)":"inherit"}">${eur(r.resteJ)}</td>`:""}</tr>`).join("")}</tbody></table></div></div>`;
}
function drawChart(){
  const el=document.getElementById("chart");if(!el)return;
  const keys=Object.keys(S.months).filter(k=>S.months[k].items&&k<=CUR).sort();if(!keys.includes(CUR))keys.push(CUR);keys.sort();
  const rows=keys.map(k=>monthData(k));
  if(rows.length<2){el.innerHTML=`<div class="empty">L'historique s'affiche dès deux mois enregistrés.</div>`;return}
  const W=760,H=300,L=58,R=30,T=14,B=34;
  const series=[["c",r=>r.fix.c],["q",r=>r.resteQ],["j",r=>r.resteJ]].filter(([k])=>k==="c"||seeW(k));
  const all=rows.flatMap(r=>series.map(s=>s[1](r)));
  let lo=Math.min(0,...all),hi=Math.max(...all);const step=hi-lo>2500?1000:500;lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step;
  const x=i=>L+(W-L-R)*i/(rows.length-1), y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo));
  let g="";for(let v=lo;v<=hi;v+=step)g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="${v===0?1.5:1}"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--muted)" font-family="var(--f-num)">${(v/1000).toLocaleString("fr-FR")} k€</text>`;
  const lbl=rows.map((r,i)=>{const[yy,mm]=r.k.split("-");const show=rows.length<=10||i%2===0||i===rows.length-1;return show?`<text x="${x(i)}" y="${H-12}" text-anchor="middle" font-size="11" fill="var(--muted)">${SH[+mm-1]} ${yy.slice(2)}</text>`:""}).join("");
  const lines=series.map(([k,f])=>{const pts=rows.map((r,i)=>`${x(i).toFixed(1)},${y(f(r)).toFixed(1)}`).join(" ");const last=rows.length-1;
    return `<polyline points="${pts}" fill="none" stroke="var(--${k})" stroke-width="2.2" stroke-linejoin="round"/>`+rows.map((r,i)=>`<circle cx="${x(i)}" cy="${y(f(r))}" r="${i===last?4.5:2.6}" fill="var(--${k})"><title>${mLabel(r.k)} : ${eur(f(r))}</title></circle>`).join("")}).join("");
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution des charges communes et du reste à vivre">${g}${lbl}${lines}</svg>`;
}

/* ---------- import CSV ---------- */
const RULES=[["Courses",/carrefour|leclerc|auchan|lidl|aldi|intermarch|super u|hyper u|monoprix|franprix|cora|grand frais|picard|match|netto|casino|drive|boulang|bakery|marie blachere|biocoop/],
 ["Transport",/\btotal\b|navette|elephantbleu|areas|esso|\bbp\b|shell|avia|sanef|autoroute|peage|sncf|\bter\b|uber(?! eats)|parking|norauto|feu vert|speedy|carburant|station|telepeage|dyneff/],
 ["Restaurants",/glace|friterie|cookie|obypay|sumup|mc do|mc donald|mcdo|burger|kfc|restaurant|resto|uber eats|deliveroo|crepe|kebab|starbucks|tacos|pizza|sushi|brasserie|cafe/],
 ["Abonnements",/netflix|spotify|disney|canal|youtube|google|apple com|icloud|prime video|deezer|m6|tf1|openai|chatgpt|gemini|playstation|xbox/],
 ["Santé",/pharmac|docteur|medecin|mutuelle|dentist|opticien|ameli|laboratoire|kine/],
 ["Animaux",/zooplus|animalis|maxi zoo|croquette|veto|veterinaire/],
 ["Crédits & dettes",/paypal|oney|cetelem|sofinco|klarna|cofidis|floa|alma|scalapay|personal finance|bnp pf|franfinance|cofinoga|younited|financo|credit moderne|carrefour banque|echeance pret|remboursement pret/],
 ["Logement",/loyer|edf|engie|veolia|suez|eau du/],
 ["Internet & téléphone",/orange|sfr|bouygues|free mobile|freebox|sosh|red by/],
 ["Impôts & cotisations",/dgfip|impot|urssaf|tresor public/],
 ["Shopping",/sephora|manomano|zalando|ebay|micromania|amazon|fnac|darty|ikea|zara|action|decathlon|cdiscount|shein|temu|primark|leroy merlin|castorama|kiabi|h m/],
 ["Retraits",/retrait|\bdab\b/],["Loisirs",/cinema|pathe|ugc|kinepolis|steam|fnac spectacle|bowling|photomaton|escape|laser/],["Crédits & dettes",/interets debiteurs|agios/]];
// virements entre vos comptes : prénoms, et nom de famille tel que la banque l'écrit sur les comptes reliés (rien de perso dans le code)
function ownRe(){const w=new Set(["quentin","juliette","boursorama","revolut","credit agricole","compte joint","epargne"]);
  for(const l of (S.bank&&S.bank.links)||[]){const n=norm(l.label||"");if(/quentin|juliette/.test(n))n.split(/\s+/).filter(x=>x.length>=3&&/^[a-z]+$/.test(x)&&!/^(monsieur|madame|mademoiselle|mme|mlle|compte|courant|joint|perso|personnel|epargne|principal)$/.test(x)).forEach(x=>w.add(x))}
  return new RegExp("("+[...w].join("|")+")")}
function guessCat(l){const n=norm(l);for(const[c,r]of RULES)if(r.test(n))return c;return "Autres"}
// une charge mise en pause reste reconnue par son libellé : ses anciens prélèvements ne sont pas comptés deux fois
// fournisseurs courants : le libellé du prélèvement porte le nom du fournisseur, pas « eau » ou « électricité »
const PROVIDERS=[[/\beau\b|eaux/,/suez|veolia|\bsaur\b|eau de |eaux de |regie des eaux|\bsede\b|\bstgs\b/],[/electri|\bgaz\b|energie/,/\bedf\b|engie|totalenergies|total energies|ekwateur|ohm energie|mint energie|\beni\b|vattenfall/],
  [/internet|box|fibre|mobile|forfait|telephone/,/\bfree\b|free mobile|\bsfr\b|\borange\b|bouygues|\bsosh\b|red by sfr|\bb and you\b/],[/habitation|\bmrh\b/,/maif|macif|matmut|groupama|axa|pacifica|allianz|\bmaaf\b|\bgmf\b/]];
const REPAY=/^(loan )?repayment\b|\bloan repayment\b|remboursement( de)? pret|echeance pret|\bech pret\b/;
// deux charges du même nom (Prêt Revolut 104 € et 246,32 €) : on garde celle dont le montant colle
function sibByAmt(r,amt,date){if(!(amt>0))return r;const k=date?date.slice(0,7):CUR,v=x=>amtFor(x,k)||+x.amount||0,fit=x=>Math.abs(v(x)-amt)<=Math.max(2,v(x)*.05);if(fit(r))return r;
  const sib=S.recurring.filter(x=>x.id!==r.id&&x.active&&!x.budget&&norm(x.name)===norm(r.name)&&fit(x));return sib.length===1?sib[0]:r}
function matchRecurring(l,acc,opt={}){const n=norm(l),byName=r=>r.active&&!r.budget&&norm(r.name).length>2&&new RegExp("\\b"+norm(r.name).replace(/^pret /,"").replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"\\b").test(n);
  let byMatch=S.recurring.find(r=>(r.match||[]).some(m=>m&&n.includes(norm(m))));
  if(byMatch)byMatch=sibByAmt(byMatch,opt.amount,opt.date);
  if(byMatch||opt.noName)return byMatch||null;
  if(acc&&REPAY.test(n)){const bw=norm((acc.bank||"")+" "+acc.name).split(/\s+/).filter(w=>w.length>=4&&!/^(compte|perso|joint|courant)$/.test(w));
    let c=S.recurring.filter(r=>r.active&&isCredit(r)&&(r.account===acc.id||bw.some(w=>norm(r.name).includes(w))));
    // plusieurs crédits sur ce compte (PayPal 4x payés avec la carte…) : le bon montant, puis le nom de la banque, puis « prêt »
    const amt=opt.amount,k=opt.date?opt.date.slice(0,7):CUR,narrow=f=>{if(c.length>1){const d=c.filter(f);if(d.length)c=d}};
    if(amt>0)narrow(r=>{const v=amtFor(r,k)||+r.amount||0;return Math.abs(v-amt)<=Math.max(2,v*.15)});
    narrow(r=>bw.some(w=>norm(r.name).includes(w)));narrow(r=>/\b(pret|loan|credit)\b/.test(norm(r.name)));
    if(c.length===1)return c[0]}
  return S.recurring.find(r=>byName(r)&&(!acc||!r.account||r.account===acc.id))||(acc?S.recurring.find(r=>byName(r)&&sameSide(r.account,acc.id)):null)||byProvider(n,acc)}
function byProvider(n,acc){const P=PROVIDERS.filter(([,re])=>re.test(n));if(!P.length)return null;
  const c=S.recurring.filter(r=>r.active&&!r.budget&&!(r.match||[]).length&&P.some(([nm])=>nm.test(norm(r.name)))&&(!acc||!r.account||r.account===acc.id||sameSide(r.account,acc.id)));
  return c.length===1?c[0]:null}
// deux comptes « du même côté » : ceux de la même personne, ou communs
const sameSide=(a,b)=>{const A=S.accounts.find(x=>x.id===a),B=S.accounts.find(x=>x.id===b);return !!(A&&B)&&ownerOf(A)===ownerOf(B)}
function parseCSV(text){
  text=text.replace(/^﻿/,"");
  const first=text.split(/\r?\n/).find(l=>l.trim())||"";
  const d=[";",",","\t"].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows=[];let row=[],f="",q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===d){row.push(f);f=""}else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(f);rows.push(row);row=[];f=""}else f+=c}
  if(f||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()));
}
const toNum=s=>{s=String(s||"").replace(/\s| |€/g,"");if(!s)return NaN;if(/,\d{1,2}$/.test(s))s=s.replace(/\./g,"").replace(",",".");else s=s.replace(/,/g,"");return parseFloat(s)};
function toDate(s){s=String(s||"").trim();let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);if(m){const y=m[3].length===2?"20"+m[3]:m[3];return `${y}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`}
  m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[1]}-${m[2]}-${m[3]}`:null}
function interpret(rows){
  // trouve la ligne d'en-tête
  let hi=rows.findIndex(r=>r.some(c=>/date/i.test(c))&&r.some(c=>/libell|label|description|montant|amount|d[ée]bit/i.test(c)));
  if(hi<0)return{error:"Je ne reconnais pas les colonnes de ce fichier. Il faut au moins une date, un libellé et un montant."};
  const h=rows[hi].map(c=>norm(c));
  const col=(...re)=>h.findIndex(c=>re.some(r=>r.test(c)));
  const cDate=col(/^date ?op/,/^dateop/,/started date/,/^date$/,/date/), cLbl=col(/^libelle/,/^label$/,/description/,/libelle/);
  const cAmt=col(/^montant/,/^amount$/), cDeb=col(/debit/), cCred=col(/credit/), cBal=col(/accountbalance/,/^balance$/,/solde/), cState=col(/^state$/);
  const ops=[];let lastBal=null,credits=0;
  for(const r of rows.slice(hi+1)){
    const date=toDate(r[cDate]);if(!date)continue;
    if(cState>=0&&r[cState]&&!/complet|termin/i.test(r[cState]))continue;
    let amt=cAmt>=0?toNum(r[cAmt]):(toNum(r[cCred])>0?toNum(r[cCred]):-Math.abs(toNum(r[cDeb])));
    if(isNaN(amt))continue;
    if(cBal>=0&&!isNaN(toNum(r[cBal])))lastBal=lastBal??{date,v:toNum(r[cBal])};
    if(cBal>=0&&!isNaN(toNum(r[cBal]))&&date>=lastBal.date)lastBal={date,v:toNum(r[cBal])};
    if(amt>0){credits+=amt;continue}
    const label=String(r[cLbl]||"").replace(/\s+/g," ").trim();
    const rec=matchRecurring(label);const internal=/\bvir(ement)?\b/i.test(norm(label))&&ownRe().test(norm(label));
    ops.push({date,label,amount:Math.abs(amt),cat:rec?rec.cat:guessCat(label),rec:rec?rec.name:null,internal,keep:!rec});
  }
  return{ops,lastBal,credits};
}
// catégories apprises : chaque commerçant reprend la catégorie de ses opérations déjà importées (une correction faite dans Dépenses prime)
const mKey=l=>norm(merchant(String(l||"").replace(/^CARTE \d\d\/\d\d\/\d\d\s+/i,"").replace(/^(Prlv|Virement)\s+/i,"")));
function learnedCats(){const m={},fixed={};S.expenses.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).forEach(e=>{const k=mKey(e.label);if(!k||!e.cat||e.internal)return;if(e.catFixed)fixed[k]=e.cat;else m[k]=e.cat});return{...m,...fixed}}
const LENDERS=/personal finance|bnp pf|franfinance|cofinoga|younited|financo|credit moderne|carrefour banque/;
const BNPL_IMP=/personal finance|bnp pf|franfinance|cofinoga|younited|financo|credit moderne|carrefour banque|paypal paiement 4x|paiement en (3|4|10) ?(x|fois)|\b[234] ?x\b|\b(10|12) ?x\b|\b[234] fois\b|\b(10|12) fois\b|scalapay|klarna|cofidis|\boney\b|\bfloa\b|\balma\b|sofinco|cetelem|echeance pret|ech pret|remboursement pret/;
const isAmex=n=>/\bamex\b|american express/.test(n);
function classify(acc,date,label,extra,amount){
  const full=label+" "+(extra||""), n=norm(full);
  // prélèvement American Express : ce sont les achats du mois d'avant (débit différé), comptés en dépenses de ce mois-là
  if(isAmex(n)&&amount>0){const pk=shiftM(date.slice(0,7),-1);const own=acc?ownerOf(acc):"quentin";
    return{date,label:`Carte Amex (achats de ${mLabel(pk).toLowerCase()})`,amount,cat:"Autres",payer:own==="commun"?"commun":own==="juliette"?"juliette":"quentin",rec:null,recId:null,internal:false,bnpl:false,dup:false,keep:true,amex:true,month:pk}}
  // charge fixe : reconnue par son libellé, ou par son montant sur le même compte (prélèvement, ou à 3 jours près de sa date)
  const byAmt=()=>acc&&S.recurring.find(r=>r.active&&r.account===acc.id&&Math.abs(amtFor(r,date.slice(0,7))-amount)<0.01&&(/^(prlv|prelevement|ech)|apple com|google|paypal europe/.test(n)||(r.day&&Math.abs(+r.day-+date.slice(8))<=3)));
  const ownVir=/^(vir|virement)\b/.test(norm(label))&&ownRe().test(n);
  let rec=matchRecurring(full,acc,{noName:ownVir,amount,date})||(ownVir?null:byAmt());
  // un organisme de paiement fractionné (PayPal 4x, Klarna…) porte plusieurs achats : il faut aussi le bon montant
  if(BNPL_IMP.test(n)||/paypal/.test(n)){const k=date.slice(0,7),near=r=>[k,shiftM(k,-1),shiftM(k,1)].some(m=>Math.abs((amtFor(r,m)||+r.amount||0)-amount)<1);
    if(rec&&!near(rec)){const w=norm(rec.name).split(" ")[0],fam=S.recurring.filter(r=>r.active&&norm(r.name).split(" ")[0]===w),k0=date.slice(0,7),d0=amtFor(rec,k0)||+rec.amount||0;
      // un seul crédit chez cet organisme (Cofidis…) : un montant un peu différent reste ce crédit ; plusieurs (PayPal 4x…) : il faut le bon montant
      rec=S.recurring.find(r=>r!==rec&&isCredit(r)&&near(r)&&(norm(r.name).split(" ")[0]===w||(r.match||[]).some(m=>m&&n.includes(norm(m)))))||(fam.length===1&&!/paypal|klarna|alma|oney|floa/.test(n)&&Math.abs(d0-amount)<=Math.max(2,d0*.15)?rec:null)}}
  const internal=!rec&&(/^(vir|virement)\b/.test(norm(label))||/^(to|transfer to|transfert vers|exchanged to)\s/.test(norm(label))||/relev\w* diff|gularisation du compte|vir inst vers|virement depuis compte/.test(n));
  const bnpl=!rec&&!internal&&BNPL_IMP.test(n);
  const L=S._learn||(S._learn=learnedCats());
  const cat=rec?rec.cat:L[mKey(label)]||guessCat(label);
  const own=acc?ownerOf(acc):"quentin";
  let payer=own==="commun"?"commun":own==="juliette"?"juliette":cat==="Courses"?"commun":"quentin";
  {const pr=payRules()[mKey(label)];if(pr&&(own==="commun"||!PRIV()||own===S.me))payer=pr}
  const clean=label.replace(/^CARTE \d\d\/\d\d\/\d\d\s+/,"").replace(/\s+CB\*\d+$/,"").replace(/^(Prlv|Virement)\s+/,"").trim();
  return{date,label:clean,amount,cat,payer,rec:rec?rec.name:null,recId:rec?rec.id:null,internal,bnpl,dup:false,keep:!rec&&!internal&&!bnpl};
}
function importPreview(){
  const im=S.import;if(im.error)return `<div class="card"><h2>Import</h2><p class="notice small">${esc(im.error)}</p><button class="btn" id="impCancel">Fermer</button></div>`;
  const kept=im.groups.reduce((s,g)=>s+g.ops.filter(o=>o.keep).length,0);
  return `<div class="card"><div class="head"><h2>Vérifier avant import</h2><span class="small muted">${im.groups.length} relevé${im.groups.length>1?"s":""}</span></div>
  <p class="small muted" style="margin:6px 0 10px">Corrige une catégorie ou qui a payé si besoin, puis importe. Les lignes grisées ne seront pas importées.</p>
  ${im.groups.map((g,gi)=>{const acc=S.accounts.find(a=>a.id===g.acc)||{};
    return `<div style="margin-top:16px;display:grid;gap:8px"><div class="head"><div>${g.known?`<h3>${esc(acc.name||"")}</h3>`:`<label class="small" style="display:grid;gap:4px"><span class="pill warn">Compte non reconnu : choisis-le</span><select data-ga="${gi}">${S.accounts.map(a=>`<option value="${a.id}" ${a.id===g.acc?"selected":""}>${esc(a.name)}</option>`).join("")}</select></label>`}<div class="small muted">${esc(g.title)}${g.period?" · "+esc(g.period):""} · ${g.ops.length} débit${g.ops.length>1?"s":""}${g.credits?` · ${eur(g.credits)} d'entrées ignorées`:""}</div></div>
      ${g.check?`<span class="pill ${g.check.ok?"good":"warn"}">${g.check.ok?"Solde vérifié":"Écart de "+eur(Math.abs(g.check.diff))}</span>`:""}</div>
      ${g.bal?`<div class="small muted">Solde au ${new Date(g.bal.date).toLocaleDateString("fr-FR")} : ${eur(g.bal.v)}${g.balNewer?" (sera enregistré)":""}</div>`:""}
      <div class="tablebox" style="max-height:380px;overflow:auto"><table class="rt rt-imp"><thead><tr><th></th><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Payé par</th><th class="r">Montant</th></tr></thead><tbody>
      ${g.ops.map((o,i)=>`<tr class="${o.keep?"":"off"}"><td class="a-chk"><input type="checkbox" data-ik="${gi}:${i}" ${o.keep?"checked":""} aria-label="Importer"></td><td class="num small a-date">${o.date.slice(8)}/${o.date.slice(5,7)}</td><td class="a-label">${esc(o.label)}${o.dup?` <span class="pill">déjà importée</span>`:""}${o.rec?` <span class="pill c">charge fixe : ${esc(o.rec)}</span>`:""}${o.internal?` <span class="pill">virement entre comptes</span>`:""}${o.bnpl?` <span class="pill warn">paiement fractionné</span>`:""}</td><td class="a-cat"><select aria-label="Catégorie" data-ic="${gi}:${i}">${CATS.map(c=>`<option ${c===o.cat?"selected":""}>${c}</option>`).join("")}</select></td><td class="a-payer"><select aria-label="Payé par" data-ip="${gi}:${i}">${Object.entries(PAYERS).map(([k,v])=>`<option value="${k}" ${k===o.payer?"selected":""}>${v}</option>`).join("")}</select></td><td class="amt a-amt">${eur(o.amount)}</td></tr>`).join("")}
      </tbody></table></div></div>`}).join("")}
  <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn primary" id="impGo" ${kept?"":"disabled"}>Importer ${kept} opération${kept>1?"s":""}</button><button class="btn" id="impCancel">Annuler</button></div></div>`;
}

/* ---------- lecture des relevés PDF ---------- */
const PDFJS="vendor/";
function loadScript(src){return new Promise((ok,ko)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>ko(new Error("load"));document.head.appendChild(s)})}
async function pdfLib(){if(window.pdfjsLib&&window.pdfjsWorker)return window.pdfjsLib;
  await loadScript(PDFJS+"pdf.min.js");await loadScript(PDFJS+"pdf.worker.min.js");
  window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+"pdf.worker.min.js";return window.pdfjsLib}
async function pdfLines(file){
  const lib=await pdfLib();const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;const lines=[];
  for(let p=1;p<=doc.numPages;p++){const tc=await(await doc.getPage(p)).getTextContent();
    const its=tc.items.filter(i=>i.str&&i.str.trim()).map(i=>({s:i.str.trim(),x:i.transform[4],y:i.transform[5],r:i.transform[4]+i.width}));
    its.sort((a,b)=>b.y-a.y||a.x-b.x);const rows=[];
    for(const it of its){const row=rows.find(r=>Math.abs(r.y-it.y)<3.5);if(row)row.items.push(it);else rows.push({y:it.y,items:[it]})}
    rows.sort((a,b)=>b.y-a.y);for(const r of rows){r.items.sort((a,b)=>a.x-b.x);
      // fusionne "2" + "269,06" -> "2 269,06"
      const m=[];for(const it of r.items){const pv=m[m.length-1];if(pv&&/^\d{1,3}$/.test(pv.s)&&/^\d{3}(,\d\d)?$/.test(it.s.split(" ")[0])&&it.x-pv.r<6){pv.s+=" "+it.s;pv.r=it.r}else m.push({...it})}
      lines.push({items:m,text:m.map(i=>i.s).join(" ").replace(/\s+/g," ").trim()})}}
  return lines;
}
const AMT_RE=/^\d{1,3}(?:[. ]\d{3})*,\d{2}$/;
const num=s=>parseFloat(String(s).replace(/[. ]/g,"").replace(",","."));
function findAcc(text){const ids=(text.match(/\d{11}/g)||[]);return S.accounts.find(a=>(a.numbers||[]).some(n=>ids.includes(n)))}
function parseStatement(lines,fallback){
  const all=lines.map(l=>l.text).join("\n");
  const isCA=/CREDIT AGRICOLE/i.test(all), isCard=/Relev.\s*de\s*Carte/i.test(all);
  const acc=findAcc(all)||S.accounts.find(a=>a.id===fallback);
  let deb=null,cred=null,start=null,end=null,endDate=null,cur=null,wantEnd=0,prevAmts=[];const endC=[];const raw=[];
  let year=null,arrMonth=12;const ar=all.match(/Date d.arr.t.\s*:\s*(\d{1,2})\s+(\S+)\s+(\d{4})/i);
  if(ar){year=+ar[3];arrMonth=MN.findIndex(m=>norm(m)===norm(ar[2]))+1||12;endDate=`${ar[3]}-${String(arrMonth).padStart(2,"0")}-${ar[1].padStart(2,"0")}`}
  const per=all.match(/du\s*(\d\d)\/(\d\d)\/(\d{4})\s*au\s*(\d\d)\/(\d\d)\/(\d{4})/);
  if(per&&!endDate)endDate=`${per[6]}-${per[5]}-${per[4]}`;
  for(const ln of lines){const t=ln.text;
    const h=ln.items.find(i=>/^D.bit$/.test(i.s)),c=ln.items.find(i=>/^Cr.dit$/.test(i.s));if(h&&c){deb=h.r;cred=c.r;continue}
    let m;
    if((m=t.match(/(?:SOLDE\s*AU\s*:?\s*\d\d\/\d\d\/\d{4}|Ancien\s*solde\s*(cr.diteur|d.biteur)\s*au\s*\S+)\s+([\d. ]+,\d\d)/))){start=num(m[2])*(m[1]&&/^d/.test(m[1])?-1:1);cur=null;continue}
    if((m=t.match(/Nouveau\s*solde\s*(?:en\s*EUR\s*:?|(cr.diteur|d.biteur)\s*au\s*\S+)\s+(-?[\d. ]+,\d\d)/))){end=num(m[2])*(m[1]&&/^d/.test(m[1])?-1:1);cur=null;continue}
    if(/Total des op|Montant frais|Page \d|r.ception d.un extrait|Boursorama - SA|Sans observation/.test(t)){cur=null;continue}
    if(/Nouveau\s*solde/i.test(t)){wantEnd=3;cur=null;prevAmts.forEach(v=>endC.push(v));ln.items.filter(i=>AMT_RE.test(i.s)).forEach(i=>endC.push(num(i.s)));continue}
    if(wantEnd){wantEnd--;ln.items.filter(i=>AMT_RE.test(i.s)).forEach(i=>endC.push(num(i.s)));continue}
    prevAmts=ln.items.filter(i=>AMT_RE.test(i.s)&&ln.items.length<=2).map(i=>num(i.s));
    const amtIt=[...ln.items].reverse().find(i=>AMT_RE.test(i.s));
    const sign=it=>isCard?-1:(deb!=null&&Math.abs(it.r-deb)>Math.abs(it.r-cred)?1:-1);
    let d=null,rest="";
    if(isCA){m=t.match(/^(\d\d)\.(\d\d)\s+\d\d\.\d\d\s+(.*)$/);if(m){const mo=+m[2];const y=year?(mo>arrMonth?year-1:year):now.getFullYear();d=`${y}-${m[2]}-${m[1]}`;rest=m[3]}}
    else{m=t.match(/^(\d\d)\/(\d\d)\/(\d{4})\s+(.*)$/);if(m&&!/^\d{5}\s/.test(m[4])){d=`${m[3]}-${m[2]}-${m[1]}`;rest=m[4]}}
    if(d){let label=rest;if(amtIt)label=label.replace(amtIt.s,"");label=label.replace(/\s+\d\d\/\d\d\/\d{4}\s*$/,"").replace(/\s{2,}/g," ").trim();
      cur={date:d,label,extra:"",amount:amtIt?sign(amtIt)*num(amtIt.s):null};raw.push(cur);continue}
    if(cur&&t.trim()){if(cur.amount==null&&amtIt){cur.amount=sign(amtIt)*num(amtIt.s);cur.extra+=" "+t.replace(amtIt.s,"")}else if(cur.extra.length<160)cur.extra+=" "+t}
  }
  const ops=raw.filter(o=>o.amount!=null);
  const sum=ops.reduce((s,o)=>s+o.amount,0);
  if(end==null&&endC.length&&start!=null){end=endC.find(v=>Math.abs(start+sum-v)<0.02)??endC.find(v=>v!==0)??null}
  const check=start!=null&&end!=null?{ok:Math.abs(start+sum-end)<0.02,diff:start+sum-end}:null;
  const debits=ops.filter(o=>o.amount<0), credits=ops.filter(o=>o.amount>0).reduce((s,o)=>s+o.amount,0);
  const title=isCard?"Relevé de carte (débit différé)":isCA?"Relevé Crédit Agricole":"Relevé Boursorama";
  const period=per?`du ${per[1]}/${per[2]} au ${per[4]}/${per[5]}/${per[6]}`:endDate?`arrêté au ${endDate.split("-").reverse().join("/")}`:"";
  const bal=!isCard&&end!=null&&endDate?{v:end,date:endDate}:null;
  const nm=isCA?all.match(/n°\s*(\d{11})/):all.match(/\d{5}\s+\d{5}\s+(\d{11})/);
  return{acc:acc?acc.id:fallback,known:!!acc,num:nm?nm[1]:null,title,period,check,credits,bal,ops:debits.map(o=>classify(acc,o.date,o.label,o.extra,Math.round(-o.amount*100)/100))};
}
async function markDuplicates(groups){
  const months=[...new Set(groups.flatMap(g=>g.ops.map(o=>o.date.slice(0,7))))].slice(0,30);if(!S.db||!months.length)return;
  try{const snap=await S.db.collection("expenses").where("month","in",months).get();const cnt={};
    snap.docs.forEach(d=>{const e=d.data();const k=`${e.account}|${e.date}|${(+e.amount).toFixed(2)}`;cnt[k]=(cnt[k]||0)+1});
    for(const g of groups)for(const o of g.ops){const k=`${g.acc}|${o.date}|${o.amount.toFixed(2)}`;if(cnt[k]>0){cnt[k]--;o.dup=true;o.keep=false}}
  }catch(_){}
}
async function readFiles(files,fallback){
  const groups=[];const errs=[];S._learn=learnedCats();
  for(const f of files){try{
    if(/\.pdf$/i.test(f.name)||f.type==="application/pdf"){const g=parseStatement(await pdfLines(f),fallback);if(g.ops.length)groups.push(g);else errs.push(f.name)}
    else{let txt=await f.text();if(/\uFFFD/.test(txt)){try{txt=new TextDecoder("windows-1252").decode(await f.arrayBuffer())}catch(_){}}
      const r=interpret(parseCSV(txt));if(r.error){errs.push(f.name);continue}const acc=S.accounts.find(a=>a.id===fallback);
      groups.push({acc:fallback,title:"Export CSV",period:f.name,check:null,credits:r.credits,bal:r.lastBal?{v:r.lastBal.v,date:r.lastBal.date}:null,ops:r.ops.map(o=>classify(acc,o.date,o.label,"",o.amount))})}
  }catch(e){errs.push(f.name)}}
  for(const g of groups){const a=S.accounts.find(x=>x.id===g.acc);g.balNewer=!!(g.bal&&(!a||!a.updatedAt||g.bal.date>=String(a.updatedAt).slice(0,10)))}
  groups.sort((a,b)=>a.acc.localeCompare(b.acc)||(a.bal?.date||"").localeCompare(b.bal?.date||""));
  await markDuplicates(groups);
  if(!groups.length)return{error:`Je n'ai trouvé aucune opération dans ${errs.length>1?"ces fichiers":"ce fichier"}. Les relevés PDF Boursorama, BoursoBank et Crédit Agricole sont reconnus, ainsi que les exports CSV.`};
  return{groups,errs};
}
// prélèvements de charges fixes vus (relevé ou banque) et salaires reçus, gardés par mois
// prélèvement pas reconnu par son libellé : charge du même compte, à 5 jours près de sa date, montant proche (une facture qui varie)
function seenGuess(g,o,taken){if(o.recId||o.internal||o.amex||!(o.amount>0)||!g.acc)return null;const k=o.date.slice(0,7),day=+o.date.slice(8);
  const ok=(r,tol)=>r.active&&!r.budget&&r.day&&!taken.has(k+"/"+r.id)&&!paidIn(k)[r.id]&&(d=>d>0&&Math.abs(d-o.amount)<=tol(d))(amtFor(r,k))&&Math.abs(+r.day-day)<=5;
  const c=S.recurring.filter(r=>r.account===g.acc&&ok(r,d=>Math.max(2,d*.15)));if(c.length)return c.length===1?c[0].id:null;
  const c2=S.recurring.filter(r=>r.account&&r.account!==g.acc&&sameSide(r.account,g.acc)&&ok(r,d=>Math.max(1,d*.03)));
  return c2.length===1?c2[0].id:null}
async function recordSeen(groups){const by={};const taken=new Set();
  for(const g of groups)for(const o of g.ops)if(o.recId)taken.add(o.date.slice(0,7)+"/"+o.recId);
  for(const g of groups)for(const o0 of g.ops){const gid=seenGuess(g,o0,taken);const o=gid?{...o0,recId:gid}:o0;if(gid)taken.add(o.date.slice(0,7)+"/"+gid);if(!o.recId)continue;const k=o.date.slice(0,7);const cur=paidIn(k)[o.recId];
    if(cur&&cur.d===o.date&&Math.abs(cur.a-o.amount)<0.005)continue;
    // plusieurs prélèvements de la même charge dans le mois (rare) : on additionne
    const prev=(by[k]&&by[k].paid[o.recId])||null;
    // même argent vu sur deux comptes (virement du joint vers Revolut, puis l'échéance prélevée) : on garde le compte de la charge, une seule fois
    {const ra=(S.recurring.find(r=>r.id===o.recId)||{}).account,ex=prev||cur;if(ex&&ex.acc&&g.acc&&ex.acc!==g.acc&&ex.d!==o.date){if(!(g.acc===ra&&ex.acc!==ra))continue;if(prev){delete by[k].paid[o.recId]}}}
    const prev2=(by[k]&&by[k].paid[o.recId])||null;
    // « o » : à qui est la charge (une charge perso est rangée dans la fiche privée du mois)
    const rp=(S.recurring.find(r=>r.id===o.recId)||{}).payer,ow=rp&&rp!=="commun"?{o:rp}:{};
    // échéance prélevée ailleurs que sur le compte de la charge (« repayment » Revolut payé par le virement du joint) : elle valide la charge, au montant de la charge
    {const r=S.recurring.find(x=>x.id===o.recId);if(r&&r.account&&g.acc!==r.account&&isCredit(r)&&REPAY.test(norm(o.label||""))){(by[k]=by[k]||{paid:{},inc:{}}).paid[o.recId]={d:o.date,a:amtFor(r,k)||o.amount,acc:r.account,via:g.acc,...ow};continue}}
    (by[k]=by[k]||{paid:{},inc:{}}).paid[o.recId]=prev2&&prev2.d!==o.date?{d:o.date,a:Math.round((prev2.a+o.amount)*100)/100,acc:g.acc,...ow}:{d:o.date,a:o.amount,acc:g.acc,...ow}}
  for(const g of groups){if(!g.inc||!g.inc.length)continue;const acc=S.accounts.find(a=>a.id===g.acc);if(!acc)continue;const own=ownerOf(acc);if(own==="commun")continue;const W=own==="juliette"?"j":"q";
    const key=((S.mine&&S.mine.salaryKey)||S.settings.salaryKey||{})[W];
    const cands=g.inc.filter(o=>o.amount>=500&&!SAL_NOT.test(norm(o.label+" "+(o.extra||"")))).map(o=>({...o,score:key&&mKey(o.label)===key?3:SAL_YES.test(norm(o.label+" "+(o.extra||"")))?2:acc.salary&&o.amount>=800?1:0})).filter(o=>o.score>0||o.amount>=800);
    const best={};for(const o of cands){const k=payMonth(o.date);if(k<shiftM(CUR,-1))continue;const b=best[k];if(!b||o.score>b.score||(o.score===b.score&&o.amount>b.amount))best[k]=o}
    for(const[k,o]of Object.entries(best)){const cur=(S.months[k]&&S.months[k].inc||{})[W];const b2=by[k]&&by[k].inc[W];
      if(b2&&(b2.s>o.score||(b2.s===o.score&&b2.a>=o.amount)))continue;
      if(cur&&cur.d===o.date&&Math.abs(cur.a-o.amount)<0.005)continue;
      (by[k]=by[k]||{paid:{},inc:{}}).inc[W]={d:o.date,a:o.amount,l:String(o.label).slice(0,80),acc:g.acc,s:o.score}}}
  for(const[k,v]of Object.entries(by)){const patch={};if(Object.keys(v.paid).length)patch.paid=v.paid;if(Object.keys(v.inc).length)patch.inc=v.inc;
    if(Object.keys(patch).length)await write(()=>S.months[k]?S.db.doc("months/"+k).update(patch):S.db.doc("months/"+k).set({label:mLabel(k),...patch}))}}
const SAL_YES=/salaire|\bpaie\b|remuneration|traitement|payroll|salary|wages|\bpole emploi\b|france travail|indemnit/;
const SAL_NOT=/top.?up|payment from|transfer from|\bfrom\b|exchange|remboursement|refund|rembt|annulation|avoir|interets|virement interne|vir inst de m |\bvir.*\b(quentin|juliette)\b|revolut|boursorama|bourso|credit agricole|epargne|livret/;
async function doImport(im){let n=0,stop=false;const ids=[];let tot=0;
  // prélèvement reconnu à son montant et sa date (libellé inconnu, autre compte) : c'est la charge fixe, pas une dépense de plus
  {const taken=new Set();for(const g of im.groups)for(const o of g.ops)if(o.recId)taken.add(o.date.slice(0,7)+"/"+o.recId);
    for(const g of im.groups)for(const o of g.ops){if(!o.keep||o.dup)continue;const gid=seenGuess(g,o,taken);if(gid){taken.add(o.date.slice(0,7)+"/"+gid);o.recId=gid;o.rec=(S.recurring.find(r=>r.id===gid)||{}).name||null;o.keep=false}}}
  // une liste qui ne s'enregistre pas n'empêche plus les autres comptes (ni leur solde) d'être mis à jour
  for(const g of im.groups){
    const batch=[],crs=[];
    for(const o of g.ops.filter(o=>o.keep)){const id="imp-"+hash(g.acc+o.date+o.label+o.amount);
      batch.push({collection:"expenses",id,amount:o.amount,data:{date:o.date,month:o.month||o.date.slice(0,7),label:o.label,amount:o.amount,cat:o.cat,payer:o.payer,account:g.acc,internal:o.internal,source:"relevé",...(o.amex?{amex:true}:{})}})}
    // échéances de crédits et paiements en plusieurs fois : gardées pour l'onglet dédié, sans être comptées en dépenses
    for(const o of g.ops.filter(o=>!o.dup&&(o.bnpl||(o.rec&&isCreditName(o.rec,o.label))))){const id="cr-"+hash(g.acc+o.date+o.label+o.amount);
      crs.push({collection:"expenses",id,data:{date:o.date,month:o.date.slice(0,7),label:o.label,amount:o.amount,cat:"Crédits & dettes",payer:o.payer,account:g.acc,internal:true,coveredBy:o.rec||"Paiement en plusieurs fois",credit:true,planned:!!o.rec,source:"relevé"}})}
    if(batch.length||crs.length){if(await write(()=>S.db.bulkSet(batch.concat(crs)))){batch.forEach(b=>{n++;ids.push(b.id);tot+=b.amount});crs.forEach(c=>ids.push(c.id))}else stop=true}
    const ga=S.accounts.find(a=>a.id===g.acc);
    if(g.num&&ga&&!(ga.numbers||[]).includes(g.num))await write(()=>S.db.doc("accounts/"+g.acc).update({numbers:[...(ga.numbers||[]),g.num]}));
    if(g.bal&&g.balNewer)await write(()=>S.db.doc("accounts/"+g.acc).update({balance:g.bal.v,updatedAt:g.bal.date+"T23:00:00Z"}))}
  await recordSeen(im.groups);
  const skip=k=>im.groups.flatMap(g=>g.ops.filter(o=>!o.keep&&k(o)).map(o=>({...o,acc:g.acc})));
  return{n,tot,ids,stop,groups:im.groups.map(g=>({acc:g.acc,title:g.title,period:g.period,check:g.check,bal:g.balNewer?g.bal:null,n:g.ops.filter(o=>o.keep).length,cats:g.ops.filter(o=>o.keep).reduce((m,o)=>(m[o.cat]=(m[o.cat]||0)+o.amount,m),{})})),
    dup:skip(o=>o.dup),fixe:skip(o=>!o.dup&&o.rec),vir:skip(o=>!o.dup&&!o.rec&&o.internal),bnpl:skip(o=>!o.dup&&o.bnpl),errs:im.errs||[]}}
function importDone(){const r=S.importDone;const accN=id=>(S.accounts.find(a=>a.id===id)||{}).name||id;
  const sk=(t,l,c)=>l.length?`<details style="margin-top:8px"><summary class="small"><b>${l.length}</b> ${t}${c?` · ${eur(l.reduce((s,o)=>s+o.amount,0))}`:""}</summary><div class="rows small" style="margin-top:6px">${l.map(o=>`<div class="row"><span><span class="num muted">${o.date.slice(8)}/${o.date.slice(5,7)}</span> ${esc(o.label)}${o.rec?` <span class="muted">→ ${esc(o.rec)}</span>`:""}</span><span class="amt">${eur(o.amount)}</span></div>`).join("")}</div></details>`:"";
  const cats=r.groups.reduce((m,g)=>{for(const[c,v]of Object.entries(g.cats))m[c]=(m[c]||0)+v;return m},{});
  return `<div class="card"><div class="head"><h2>${r.n?`${r.n} opération${r.n>1?"s":""} importée${r.n>1?"s":""}`:"Rien de nouveau à importer"}</h2>${r.n?`<span class="pill good">${eur(r.tot)}</span>`:""}</div>
    <div class="rows small" style="margin-top:10px">${r.groups.map(g=>`<div class="row"><span><b>${esc(accN(g.acc))}</b> <span class="muted">· ${esc(g.period||g.title)}</span>${g.bal?`<div class="muted">solde mis à jour : ${eur(g.bal.v)}</div>`:""}</span><span>${g.check?`<span class="pill ${g.check.ok?"good":"warn"}">${g.check.ok?"Solde vérifié":"Écart "+eur(Math.abs(g.check.diff))}</span>`:""} <span class="amt">${g.n}</span></span></div>`).join("")}</div>
    ${Object.keys(cats).length?`<div class="label" style="margin:14px 0 6px">Classé automatiquement</div><div style="display:flex;flex-wrap:wrap;gap:6px">${Object.entries(cats).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`<span class="pill c">${esc(c)} ${eur(v,0)}</span>`).join("")}</div>`:""}
    <div class="label" style="margin:14px 0 2px">Non importé, déjà compté ailleurs</div>
    ${sk("déjà importées",r.dup)}${sk("charges fixes déjà dans le prévisionnel",r.fixe,1)}${sk("virements entre vos comptes",r.vir,1)}
    ${r.bnpl.length?`<div class="alert" style="--ac:var(--warn);margin-top:10px"><span><b>${r.bnpl.length} échéance${r.bnpl.length>1?"s":""} de paiement en plusieurs fois</b> pour ${eur(r.bnpl.reduce((s,o)=>s+o.amount,0))}, non reconnue${r.bnpl.length>1?"s":""} dans tes charges fixes. Ajoute-les dans le Prévisionnel avec leur durée pour qu'elles soient comptées.</span></div>${sk("paiements en plusieurs fois",r.bnpl,1)}`:""}
    ${!r.dup.length&&!r.fixe.length&&!r.vir.length&&!r.bnpl.length?`<p class="small muted">Aucune.</p>`:""}
    ${r.errs.length?`<p class="notice small" style="margin-top:10px">Fichier${r.errs.length>1?"s":""} non lu${r.errs.length>1?"s":""} : ${r.errs.map(esc).join(", ")}</p>`:""}
    ${r.stop?`<p class="notice small" style="margin-top:10px">Une partie de l'import n'a pas pu être enregistrée. Relance-le : les opérations déjà importées seront ignorées.${S.lastErr?`<br><span class="muted">Détail : ${esc(S.lastErr)}</span>`:""}</p>`:""}
    <p class="small muted" style="margin:12px 0 0">Une catégorie à corriger ? Change-la dans Dépenses : les prochains imports du même commerçant suivront.</p>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn primary" data-go="depenses">Voir les dépenses</button>${r.ids.length?(isPend("u")?`<button class="btn" id="impUndo" style="background:var(--bad);color:#fff;border-color:var(--bad)">Supprimer ces opérations ?</button>`:`<button class="btn" id="impUndo">Annuler cet import</button>`):""}<button class="btn ghost" id="impClose">Fermer</button></div></div>`}
function hash(s){let h=5381;for(let i=0;i<s.length;i++)h=(h*33^s.charCodeAt(i))>>>0;return h.toString(36)}

/* ---------- événements ---------- */
document.getElementById("prevM").onclick=()=>{S.month=shiftM(S.month,-1);subExpenses();render()};
document.getElementById("nextM").onclick=()=>{S.month=shiftM(S.month,1);subExpenses();render()};
document.querySelector("nav.tabs").onclick=e=>{const b=e.target.closest("button");if(!b)return;S.view=b.dataset.v;try{sessionStorage.setItem("bf.view",S.view)}catch(_){}render()};
main.addEventListener("click",async e=>{
  const t=e.target.closest("button")||e.target;
  if(t.dataset.pf){S.payFilter=t.dataset.pf;render();return}
  if(t.dataset.scope){S.scope=t.dataset.scope;render();return}
  if(t.dataset.crw){S.crWho=t.dataset.crw;render();return}
  const cmi=e.target.closest("[data-cmi]");if(cmi){S.calcIdx=+cmi.dataset.cmi;render();return}
  if(t.dataset.cm){S.calcIdx=Math.max(0,Math.min(11,(S.calcIdx||0)+ +t.dataset.cm));render();return}
  if(t.id==="gUseMax"){document.getElementById("gTarget").value=t.dataset.v;return}
  const cb=t.closest("[data-calc]");if(cb){const k=cb.dataset.calc;S.calcOpen={...(S.calcOpen||{}),[k]:!(S.calcOpen||{})[k]};render();return}
  if(t.dataset.hide&&!isPend("h:"+t.dataset.hide)){askConfirm("h:"+t.dataset.hide);return}
  if(t.dataset.hide)S.pending=null;
  if(t.dataset.greset){const g=S.goals.find(x=>x.id===t.dataset.greset);if(!isPend("r:"+g.id)){S.openGoal=g.id;askConfirm("r:"+g.id);return}S.pending=null;
    await write(()=>S.db.doc("goals/"+g.id).update({saved:0,history:[]}),`${g.name} remis à zéro`);return}
  if(t.dataset.hide||t.dataset.unhide){const h=new Set(S.settings.hidden||[]);t.dataset.hide?h.add(t.dataset.hide):h.delete(t.dataset.unhide);
    await write(()=>S.db.doc("settings/main").update({hidden:[...h]}),t.dataset.hide?"Objectif supprimé":"Objectif remis");return}
  if(t.dataset.noprec){await write(()=>S.db.doc("settings/main").update({noPrec:true}),"Suggestion retirée");return}
  if(t.dataset.crdone){const k=t.dataset.crdone,ids=new Set((t.dataset.ids||"").split(",").filter(Boolean));const l=(S.expRaw||[]).filter(e=>e.credit&&!e.planned&&(crKey(e)===k||ids.has(e.id)));
    for(const e of l)await write(()=>S.db.doc("expenses/"+e.id).update({planned:true,coveredBy:"terminé"}));toast("Noté comme terminé");return}
  if(t.dataset.pw){S.prevWho=t.dataset.pw;render();return}
  if(t.dataset.ef){S.expFilter=t.dataset.ef;render();return}
  if(t.dataset.pcol){S.prevCol=+t.dataset.pcol;render();return}
  if(t.dataset.go){S.view=t.dataset.go;S.more=false;try{sessionStorage.setItem("bf.view",S.view)}catch(_){}render();window.scrollTo(0,0);return}
  if(t.dataset.del){const r=S.recurring.find(x=>x.id===t.dataset.del);if(!r)return;if(!isPend("d:"+r.id)){askConfirm("d:"+r.id);return}S.pending=null;
    await write(()=>S.db.doc("recurring/"+r.id).delete(),`${r.name} supprimée`);return}
  if(t.dataset.gadd){const g=S.goals.find(x=>x.id===t.dataset.gadd);const inp=document.getElementById("gv-"+g.id);const v=parseFloat(String(inp.value).replace(",","."));if(isNaN(v)||!v)return inp.focus();
    await write(()=>S.db.doc("goals/"+g.id).update({saved:Math.round(((+g.saved||0)+v)*100)/100,history:[...(g.history||[]),{d:new Date().toISOString(),v}]}),v>0?`${eur(v)} mis de côté`:"Retrait enregistré");return}
  if(t.dataset.gdel){const g=S.goals.find(x=>x.id===t.dataset.gdel);if(!g)return;if(!isPend("g:"+g.id)){askConfirm("g:"+g.id);return}S.pending=null;
    await write(()=>S.db.doc("goals/"+g.id).delete(),`${g.name} supprimé`);return}
  if(t.dataset.gsug){await write(()=>S.db.collection("goals").add({name:"Épargne de précaution",target:+t.dataset.gsug,saved:0,deadline:null,monthly:+t.dataset.gm,payer:"commun",place:"Livret A",order:Date.now()}),"Objectif créé");return}
  if(t.dataset.dexp){if(!isPend("e:"+t.dataset.dexp)){askConfirm("e:"+t.dataset.dexp);return}S.pending=null;
    await write(()=>S.db.doc("expenses/"+t.dataset.dexp).delete(),"Dépense supprimée");return}
  if(t.id==="closeM"){const md=monthData(S.month);
    await write(()=>S.db.doc("months/"+S.month).set({...(S.months[S.month]||{}),label:mLabel(S.month),rev:revOnly(S.month),items:md.items.map(i=>({name:i.name,cat:i.cat,c:i.c,j:i.j,q:i.q})),source:"clôture"}),`${mLabel(S.month)} clôturé`);return}
  if(t.dataset.defend){const id=t.dataset.defend;
    if(id==="amex")await write(()=>S.db.doc(mineDoc()).update({amexUntil:CUR}),"American Express : dernier prélèvement différé prévu");
    else await write(()=>S.db.doc("accounts/"+id).update({deferredUntil:CUR}),`Débit immédiat à partir de ${mLabel(shiftM(CUR,1)).toLowerCase()}`);return}
  if(t.dataset.defgoal){const v=+t.dataset.defgoal;await write(()=>S.db.doc("goals/sortie-differe-"+(S.me||"quentin")).set({name:"Sortie du débit différé",target:v,saved:0,deadline:shiftM(CUR,3),monthly:Math.ceil(v/3),payer:S.me||"quentin",place:"Compte courant",order:Date.now()}),"Objectif créé");return}
  if(t.dataset.defamexrec){await write(()=>S.db.doc("recurring/"+t.dataset.defamexrec).update({active:false}),"Charge retirée du prévisionnel");return}
  if(t.dataset.recamt){const[rid,v]=t.dataset.recamt.split("|");const r=S.recurring.find(x=>x.id===rid);if(!r||!(+v>0))return;const am={...(r.amounts||{})};Object.keys(am).filter(k=>k>=CUR).forEach(k=>delete am[k]);
    await write(()=>S.db.doc("recurring/"+rid).update({amount:+v,amounts:am}),`${r.name} : ${eur(+v)} à partir de ce mois`);return}
  if(t.dataset.notdaily){const a=S.accounts.find(x=>x.id===t.dataset.notdaily);await write(()=>S.db.doc("accounts/"+a.id).update({notDaily:true}),`${a.name} : plus compté comme compte du quotidien`);return}
  if(t.dataset.prdel){const k=t.dataset.prdel;await write(()=>S.db.doc(mineDoc()).update({payerRules:{[k]:null}}),"Règle oubliée");return}
  if(t.dataset.unend){const r=S.recurring.find(x=>x.id===t.dataset.unend);if(!r)return;await write(()=>S.db.doc("recurring/"+r.id).update({until:null}),`${r.name} reprend (sans fin) : choisis sa durée si besoin`);return}
  if(t.dataset.diffok){const[id,k]=t.dataset.diffok.split("|");const r=S.recurring.find(x=>x.id===id);if(!r)return;
    await write(()=>S.db.doc("recurring/"+id).update({diffOk:{[k]:true}}),`${r.name} : on garde ${eur(+r.amount||0)}, écart de ${mLabel(k).toLowerCase()} accepté`);return}
  if(t.dataset.orphno){try{const no=JSON.parse(localStorage.getItem("bf.orphNo")||"[]");no.push(t.dataset.orphno);localStorage.setItem("bf.orphNo",JSON.stringify(no))}catch(_){}render();return}
  if(t.dataset.restore){const o=orphanCharges().find(x=>x.id===t.dataset.restore);if(!o)return;const inp=document.getElementById("ra-"+o.id),amt=Math.round((parseFloat(String(inp&&inp.value||o.usual).replace(",","."))||o.usual)*100)/100;
    await write(()=>S.db.doc("recurring/"+o.id).set({name:o.name,amount:amt,payer:o.payer,cat:o.cat,account:o.acc||null,day:o.day,active:true,order:0,...(Math.abs(o.a-amt)>0.5?{diffOk:{[o.k]:true}}:{})}),`${o.name} remis : ${eur(amt)} le ${o.day}`);return}
  if(t.dataset.copyowe){const tx=(window.BF_owe||{})[t.dataset.copyowe];if(!tx)return;
    try{if(navigator.share)await navigator.share({text:tx});else{await navigator.clipboard.writeText(tx);toast("Détail copié : colle-le dans un message")}}catch(e){if(!(e&&e.name==="AbortError"))try{await navigator.clipboard.writeText(tx);toast("Détail copié : colle-le dans un message")}catch(_){toast("Copie impossible")}}return}
  if(t.dataset.envmove){const[id,acc,m]=t.dataset.envmove.split("|");const r=S.recurring.find(x=>x.id===id);const a=S.accounts.find(x=>x.id===acc);
    await write(()=>S.db.doc("recurring/"+id).update({accFrom:{[m]:acc}}),`${r.cat||r.name} : ${a.name} à partir de ${mLabel(m).toLowerCase()}`);return}
  if(t.dataset.envundo){const r=S.recurring.find(x=>x.id===t.dataset.envundo);const af={};Object.keys(r.accFrom||{}).filter(m=>m>CUR).forEach(m=>af[m]=null);
    await write(()=>S.db.doc("recurring/"+r.id).update({accFrom:af}),"Annulé");return}
  if(t.dataset.setmargin){const v=+t.dataset.setmargin;await write(()=>S.db.doc("settings/main").update({margin:v}),`Marge de sécurité : ${eur(v,0)} par compte`);return}
  // prélèvement bien passé mais que l'appli n'a pas reconnu (libellé ou montant inattendu) : validé à la main, au montant prévu
  if(t.dataset.paidok){const r=S.recurring.find(x=>x.id===t.dataset.paidok);if(!r)return;const k=CUR,due=amtFor(r,k),d=`${k}-${String(Math.min(28,+r.day||1)).padStart(2,"0")}`,ow=r.payer&&r.payer!=="commun"?{o:r.payer}:{};
    await write(()=>S.db.doc("months/"+k)[S.months[k]?"update":"set"]({...(S.months[k]?{}:{label:mLabel(k)}),paid:{[r.id]:{d,a:due,acc:r.account||null,manual:true,...ow}}}),`${r.name} : noté comme passé (${eur(due)})`);return}
  if(t.dataset.noskip){const r=S.recurring.find(x=>x.id===t.dataset.noskip);if(!r)return;
    await write(()=>S.db.doc("recurring/"+r.id).update({amounts:{...(r.amounts||{}),[CUR]:0}}),`${r.name} : rien ce mois-ci (modifiable dans le Prévisionnel)`);return}
  if(t.dataset.mkcr){const x=repeatCands().find(x=>x.k===t.dataset.mkcr);if(!x)return;const f0=x.l[0];
    // 1er paiement un peu différent, le mois d'avant (Amazon 4x : 37,98 puis 34,57)
    const pre=(S.expRaw||[]).find(e=>!e.credit&&e.account===f0.account&&merchant(e.label)===x.m&&e.date.slice(0,7)===shiftM(f0.date.slice(0,7),-1)&&Math.abs(+e.amount-x.a)<=x.a*.2);
    const ids=[...x.l,...(pre?[pre]:[])].map(e=>e.id);
    await write(async()=>{for(const id of ids)await S.db.doc("expenses/"+id).update({credit:true,internal:true,planned:false,coveredBy:"Paiement en plusieurs fois",cat:"Crédits & dettes"})},`${x.m} : à ajouter ci-dessous avec le nombre de fois`);return}
  if(t.dataset.nocr){const k=t.dataset.nocr;await write(()=>S.db.doc(mineDoc()).update({notCredit:[...new Set([...((S.mine&&S.mine.notCredit)||[]),k])]}),"Noté, je ne le proposerai plus");return}
  if(t.dataset.recacc){const[rid,acc]=t.dataset.recacc.split("|");const a=S.accounts.find(x=>x.id===acc);await write(()=>S.db.doc("recurring/"+rid).update({account:acc}),`Compte mis à jour : ${a?a.name:""}`);return}
  if(t.dataset.seenpick){const[rid,eid]=t.dataset.seenpick.split("|");const r=S.recurring.find(x=>x.id===rid),e=S.expenses.find(x=>x.id===eid);if(!r||!e)return;
    const k=e.date.slice(0,7),key=mKey(e.label).replace(/^((prlv|prelevement|sepa|europeen|ech|echeance)\s+)+/,""),ow=r.payer&&r.payer!=="commun"?{o:r.payer}:{};
    const ok=await write(async()=>{await S.db.doc("months/"+k)[S.months[k]?"update":"set"]({...(S.months[k]?{}:{label:mLabel(k)}),paid:{[rid]:{d:e.date,a:+e.amount,acc:e.account||r.account,...ow}}});
      await S.db.doc("recurring/"+rid).update({...(key.length>=3&&!(r.match||[]).includes(key)?{match:[...(r.match||[]),key]}:{}),...(e.account&&e.account!==r.account?{account:e.account}:{})});
      await S.db.doc("expenses/"+eid).delete()},`${r.name} : vu le ${dmy(e.date)}, reconnu automatiquement la prochaine fois`);return}
  if(t.dataset.amexcancel){await write(()=>S.db.doc(mineDoc()).update({amexCancelled:CUR,amexUntil:amexM("amexUntil")||shiftM(CUR,-1)}),"Amex annulée : plus de rappel");return}
  if(t.id==="faceT"){if(BF_lock.enabled()){BF_lock.disable();toast("Face ID désactivé")}else{try{await BF_lock.enable();toast("Face ID activé : il sera demandé à l'ouverture")}catch(e){toast(e&&e.name==="NotAllowedError"?"Face ID annulé":"Face ID indisponible sur cet appareil")}}render();return}
  if(t.id==="girlyT"){try{localStorage.setItem("bf.girly",isGirly()?"0":"1")}catch(_){}applyGirly();render();return}
  if(t.id==="impCancel"){S.import=null;render();return}
  if(t.id==="impClose"){S.importDone=null;render();return}
  if(t.id==="impUndo"){if(!isPend("u")){askConfirm("u");return}S.pending=null;const ids=S.importDone.ids;t.disabled=true;
    const k=await write(()=>S.db.bulkDelete(ids.map(id=>({collection:"expenses",id}))))?ids.length:0;
    S.importDone=null;toast(`Import annulé : ${k} opération${k>1?"s":""} retirée${k>1?"s":""}`);render();return}
  if(t.id==="impGo"){const im=S.import;t.disabled=true;t.textContent="Import en cours…";S.importDone=await doImport(im);S.import=null;render();return}
});
function updGoalMax(){const el=document.getElementById("gMax");if(!el)return;const d=document.getElementById("gDeadline").value,p=document.getElementById("gPayer").value,sv=parseFloat(document.getElementById("gSaved").value)||0;
  const mx=maxBy(d,p,null,sv);el.innerHTML=mx?`Au maximum d'ici ${mLabel(d).toLowerCase()} : <b>${eur(mx.tot,0)}</b> <button type="button" class="btn ghost small" id="gUseMax" data-v="${Math.floor(mx.tot/10)*10}">Utiliser</button>`:d?`<span style="color:var(--bad)">Choisis une date à partir de ${mLabel(baseM()).toLowerCase()}.</span>`:""}
main.addEventListener("input",e=>{if(["gDeadline","gPayer","gSaved"].includes(e.target.id))updGoalMax();
  const f=e.target.closest&&e.target.closest("form.crAdd");if(f&&(e.target.name==="tot"||e.target.name==="first")){const p=f.querySelector(".crLeft");if(p)p.innerHTML=crLeftTxt(f.first.value,parseInt(f.tot.value,10),f.dataset.last)}});
main.addEventListener("change",async e=>{
  if(["gDeadline","gPayer","gSaved"].includes(e.target.id)){updGoalMax();return}
  const t=e.target;const tr=t.closest("tr[data-id]");
  if(t.dataset.kind){const r=S.recurring.find(x=>x.id===t.dataset.kind);if(!r)return;const b=t.value==="b";
    const cat=b&&["Abonnements","Crédits & dettes","Assurances"].includes(r.cat)?(guessCat(r.name)!=="Autres"?guessCat(r.name):"Autres"):r.cat;
    await write(()=>S.db.doc("recurring/"+r.id).update(b?{budget:true,day:null,cat,every:1,anchor:null}:{budget:false}),b?`${r.name} : enveloppe ${cat}, tes achats de cette catégorie sont pris dedans`:`${r.name} : prélèvement`);return}
  if(t.dataset.durmode){const r=S.recurring.find(x=>x.id===t.dataset.durmode);const m=t.value,cur=durValue(r);const n=cur==="0"?(m==="t"?12:1):Math.max(1,+cur.slice(2));
    await write(()=>S.db.doc("recurring/"+r.id).update(durFromValue(m==="0"?"0":m+":"+n,r.from||baseM())),m==="0"?"Durée retirée":"Durée enregistrée");return}
  if(t.dataset.durn){const r=S.recurring.find(x=>x.id===t.dataset.durn);const n=parseInt(t.value,10);if(!(n>=0)||n>600)return;const m=r.installments?"t":"r";
    if(m==="t"&&n<1)return;
    await write(()=>S.db.doc("recurring/"+r.id).update(n===0?{installments:null,until:shiftM(baseM(),-1)}:durFromValue(m+":"+n,r.from||CUR)),n===0?"Dernière échéance passée":"Durée enregistrée");return}
  if(t.dataset.durfrom){const r=S.recurring.find(x=>x.id===t.dataset.durfrom);if(!/^\d{4}-\d{2}$/.test(t.value))return;
    await write(()=>S.db.doc("recurring/"+r.id).update(durFields(+r.installments,t.value)),"Date de début enregistrée");return}
  if(t.dataset.pday){let v=parseInt(t.value,10);v=v>=1&&v<=31?v:null;await write(()=>S.db.doc("recurring/"+t.dataset.pday).update({day:v}),v?`Prélevé le ${v}`:"Jour retiré");return}
  if(t.dataset.sc){const set=new Set(sharedCats());t.checked?set.add(t.dataset.sc):set.delete(t.dataset.sc);
    await write(()=>S.db.doc("settings/main").update({sharedCats:[...set]}),"Règle de partage enregistrée");return}
  if(t.dataset.freq){const r=S.recurring.find(x=>x.id===t.dataset.freq);const e=+t.value||1;
    await write(()=>S.db.doc("recurring/"+r.id).update({every:e,anchor:e>1?(r.anchor||nextDue(r)||baseM()):null,yearMonth:null}),e>1?"Fréquence enregistrée":"Tous les mois");return}
  if(t.dataset.anchor){if(!/^\d{4}-\d{2}$/.test(t.value))return;await write(()=>S.db.doc("recurring/"+t.dataset.anchor).update({anchor:t.value}),"Prochain paiement enregistré");return}
  if(t.dataset.tgt){const v=parseFloat(t.value);if(isNaN(v)||v<0)return;await write(()=>S.db.doc("settings/main").update({targets:{...(S.settings.targets||{}),[t.dataset.tgt]:v}}),"Objectif enregistré");return}
  if(t.dataset.gf){const[id,f]=t.dataset.gf.split("|");let v=t.value.trim();if(["target","saved","monthly"].includes(f)){v=v===""?null:parseFloat(v);if(v!=null&&isNaN(v))return}if(f==="deadline"&&v&&!/^\d{4}-\d{2}$/.test(v))return;
    await write(()=>S.db.doc("goals/"+id).update({[f]:v||(f==="saved"?0:null)}),"Enregistré");return}
  if(t.dataset.pacc){await write(()=>S.db.doc("recurring/"+t.dataset.pacc).update({account:t.value}),t.value?"Compte enregistré":"Compte retiré");return}
  if(t.dataset.pn){const v=t.value.trim();if(!v)return;await write(()=>S.db.doc("recurring/"+t.dataset.pn).update({name:v}),"Renommé");return}
  if(tr&&t.dataset.f){const id=tr.dataset.id;let v=t.type==="checkbox"?t.checked:t.value;if(t.dataset.f==="name"){v=v.trim();if(!v)return}if(t.dataset.f==="amount"){v=parseFloat(String(v).replace(",","."));if(isNaN(v))return}
    if(t.dataset.f==="day"){v=parseInt(v,10);v=v>=1&&v<=31?v:null}
    if(t.dataset.f==="amount"){const r=S.recurring.find(x=>x.id===id);if(r){const{id:_,...doc}=r;const am={};for(const[k,x]of Object.entries(r.amounts||{}))if(k<CUR)am[k]=x;
      // le montant général remplace les montants mois par mois à partir du mois en cours
      await write(()=>S.db.doc("recurring/"+id).set({...doc,amount:v,amounts:am}),"Enregistré");return}}
    await write(()=>S.db.doc("recurring/"+id).update({[t.dataset.f]:v}),"Enregistré");return}
  const gi=k=>{const[a,b]=String(k).split(":");return S.import.groups[+a].ops[+b]};
  if(t.dataset.ik!=null){gi(t.dataset.ik).keep=t.checked;render();return}
  if(t.dataset.ic!=null){gi(t.dataset.ic).cat=t.value;return}
  if(t.dataset.ip!=null){gi(t.dataset.ip).payer=t.value;return}
  if(t.dataset.pa){const[id,k]=t.dataset.pa.split("|");const v=t.value===""?0:parseFloat(t.value);if(isNaN(v))return;
    await write(()=>S.db.doc("recurring/"+id).update({amounts:{[k]:v}}),"Enregistré");return}
  if(t.dataset.pc){const k=t.dataset.pc;const v=t.value===""?0:parseFloat(t.value);if(isNaN(v))return;const f=(S.prevWho||S.me||"juliette")==="juliette"?"contribJ":"contribQ";
    await write(()=>S.months[k]?S.db.doc("months/"+k).update({[f]:v}):S.db.doc("months/"+k).set({label:mLabel(k),[f]:v}),"Enregistré");return}
  if(t.dataset.pr2){const[W,k]=t.dataset.pr2.split("|");const v=parseFloat(t.value);if(isNaN(v))return;
    await write(()=>S.months[k]?S.db.doc("months/"+k).update({rev:{[W]:v}}):S.db.doc("months/"+k).set({label:mLabel(k),rev:{[W]:v}}),"Enregistré");return}
  if(t.dataset.pr){const k=t.dataset.pr;const v=parseFloat(t.value);if(isNaN(v))return;const W=(S.prevWho||S.me||"juliette")==="juliette"?"j":"q";
    await write(()=>S.months[k]?S.db.doc("months/"+k).update({rev:{[W]:v}}):S.db.doc("months/"+k).set({label:mLabel(k),rev:{[W]:v}}),"Enregistré");return}
  if(t.dataset.ga!=null){const g=S.import.groups[+t.dataset.ga];g.acc=t.value;const a=S.accounts.find(x=>x.id===g.acc);
    g.ops=g.ops.map(o=>{const c=classify(a,o.date,o.label,"",o.amount);return{...c,label:o.label,dup:o.dup,keep:o.dup?false:c.keep}});render();return}
  if(t.id==="iReview"){S.reviewImport=t.checked;try{localStorage.setItem("bf.review",t.checked?"1":"")}catch(_){}return}
  if(t.dataset.epay){const e=S.expenses.find(x=>x.id===t.dataset.epay);if(!e)return;const w=t.value,k=mKey(e.label),acc=S.accounts.find(a=>a.id===e.account);
    // même commerçant, même compte côté : on applique et on retient (sauf les achats choisis un par un)
    const same=k?S.expenses.filter(x=>x.id!==e.id&&!x.payerSet&&!x.internal&&x.payer!==w&&mKey(x.label)===k&&x.account&&(x.account===e.account||sameSide(x.account,e.account))&&x.date>=shiftM(CUR,-2)):[];
    const nm=esc(merchant(e.label)||e.label);
    await write(async()=>{await S.db.doc("expenses/"+e.id).update({payer:w,payerAuto:false,payerSet:true});
      for(const x of same)await S.db.doc("expenses/"+x.id).update({payer:w,payerAuto:true,payerRule:true});
      if(k&&(!acc||ownerOf(acc)==="commun"||ownerOf(acc)===S.me||!PRIV()))await S.db.doc(mineDoc()).update({payerRules:{[k]:w}})},
      `${w==="commun"?"Commun":"À "+PAYERS[w]} : ${nm}${same.length?` et ${same.length} autre${same.length>1?"s":""} achat${same.length>1?"s":""} ${nm}`:""}. Les prochains suivront.`);return}
  if(t.dataset.encpay){const[aid,key]=t.dataset.encpay.split("§");const w=t.value;
    await write(()=>S.db.doc("accounts/"+aid).update({encPayer:{[key]:w}}),`${w==="commun"?"Commun":"À "+PAYERS[w]} (achat en attente)`);return}
  if(t.dataset.ecat){const e=S.expenses.find(x=>x.id===t.dataset.ecat);if(!e)return;const k=mKey(e.label),c=t.value;
    // « Crédits & dettes » sur un achat : c'est une échéance (Amazon 4x…). On prend aussi les mêmes échéances des mois voisins, pas tous les achats du marchand
    if(c==="Crédits & dettes"){const m=merchant(e.label),near=x=>!x.credit&&x.account===e.account&&merchant(x.label)===m&&Math.abs(+x.amount-+e.amount)<=+e.amount*.2;
      const chain=[e];for(const dir of[-1,1]){let k0=e.date.slice(0,7);for(;;){k0=shiftM(k0,dir);const n=S.expenses.filter(x=>near(x)&&x.date.slice(0,7)===k0);if(n.length!==1)break;chain.push(n[0])}}
      await write(async()=>{for(const x of chain)await S.db.doc("expenses/"+x.id).update({credit:true,internal:true,planned:false,coveredBy:"Paiement en plusieurs fois",cat:c,catFixed:true})},
        `${chain.length} échéance${chain.length>1?"s":""} ${esc(m)} : ajoute-la dans Crédits avec le nombre de fois`);return}
    const same=S.expenses.filter(x=>x.id!==e.id&&!x.catFixed&&x.cat!==c&&mKey(x.label)===k);
    await write(()=>S.db.doc("expenses/"+e.id).update({cat:c,catFixed:true}));
    for(const x of same)await write(()=>S.db.doc("expenses/"+x.id).update({cat:c}));
    toast(same.length?`${c} : ${same.length+1} opérations « ${merchant(e.label)} » reclassées, les prochaines suivront`:`Classé en ${c}, les prochains imports suivront`);return}
  if(t.id==="iFile"&&t.files.length){const files=[...t.files];const acc=document.getElementById("iAcc").value;
    S.importing=true;S.import=null;S.importDone=null;render();
    try{S.import=await readFiles(files,acc)}catch(e){S.import={error:"La lecture des relevés a échoué. Réessaie avec le PDF d'origine envoyé par la banque."}}
    // import automatique, sauf si on veut vérifier, ou si un relevé vient d'un compte non reconnu
    if(S.import&&!S.import.error&&!S.reviewImport&&S.import.groups.every(g=>g.known!==false)){S.importing=2;render();S.importDone=await doImport(S.import);S.import=null}
    S.importing=false;render();(document.getElementById("impGo")||document.getElementById("impUndo")||document.getElementById("impClose"))?.scrollIntoView({block:"nearest"})}
});
main.addEventListener("submit",async e=>{
  e.preventDefault();S.allowOnce=true;const f=e.target;const val=id=>{const el=document.getElementById(id);return el?el.value:""};
  if(f.id==="revForm"){const rev={};for(const[W,id]of[["q","revQ"],["j","revJ"]]){const v=parseFloat(String(val(id)).replace(",","."));if(!isNaN(v))rev[W]=v}if(!Object.keys(rev).length)return;const ex=S.months[S.month];
    await write(()=>ex?S.db.doc("months/"+S.month).update({rev}):S.db.doc("months/"+S.month).set({label:mLabel(S.month),rev}),"Revenus enregistrés")}
  if(f.id==="recForm"){const amount=parseFloat(val("rAmt"));if(isNaN(amount))return;
    await write(()=>S.db.collection("recurring").add({name:val("rName").trim(),amount,payer:val("rPayer"),cat:val("rCat"),account:val("rAcc"),day:(d=>d>=1&&d<=31?d:null)(parseInt(val("rDay"),10)),every:+val("rFreq")||1,anchor:+val("rFreq")>1?val("rAnchor"):null,...durFromValue(durFormValue("rDur"),val("rFrom")),active:true,variable:false,order:Date.now()}),"Charge ajoutée")}
  if(f.id==="expForm"){const amount=parseFloat(val("eAmt"));const date=val("eDate");if(isNaN(amount)||!date)return;
    if(await write(()=>S.db.collection("expenses").add({date,month:date.slice(0,7),label:val("eLbl").trim(),amount,cat:val("eCat"),payer:val("ePayer"),account:val("eAcc"),internal:false,source:"manuel"}),"Dépense ajoutée")){f.reset();document.getElementById("eDate").value=date}}
  if(f.id==="prevAdd"){const who=S.prevWho||S.me||"juliette";const amount=parseFloat(val("paAmt"))||0;
    await write(()=>S.db.collection("recurring").add({name:val("paName").trim(),amount,payer:who,cat:val("paCat"),account:val("paAcc"),day:(d=>d>=1&&d<=31?d:null)(parseInt(val("paDay"),10)),every:+val("paFreq")||1,anchor:+val("paFreq")>1?val("paAnchor"):null,...durFromValue(durFormValue("paDur"),val("paFrom")),active:true,variable:false,order:Date.now()}),"Ligne ajoutée")}
  if(f.classList.contains("crAdd")){const amount=parseFloat(f.amt.value),tot=parseInt(f.tot.value,10),first=/^\d{4}-\d{2}$/.test(f.first.value)?f.first.value:null;if(isNaN(amount)||!(tot>0)||!first)return;const d=f.dataset;
    const end=shiftM(first,tot-1),left=Math.max(0,tot-(monthsBetween(first,d.last)+1)),fa=+d.fa;
    const ids=new Set((d.ids||"").split(",").filter(Boolean));
    const ok=left<=0||await write(()=>S.db.collection("recurring").add({name:d.name,amount,payer:d.payer||"quentin",cat:"Crédits & dettes",account:d.acc,day:+d.day||null,every:1,match:[norm(d.m||d.name)],installments:tot,from:first,until:end,
      ...(fa>0&&Math.abs(fa-amount)>0.005?{amounts:{[first]:fa}}:{}),active:true,variable:false,order:Date.now()}),`${d.name} : ${tot} fois, il en reste ${left} (dernier en ${mLabel(end).toLowerCase()})`);
    // les prélèvements déjà vus deviennent « prévus »
    if(ok)for(const e of (S.expRaw||[]).filter(e=>e.credit&&!e.planned&&(ids.has(e.id)||(merchant(e.label)===d.m&&Math.abs(+e.amount-amount)<1))))await write(()=>S.db.doc("expenses/"+e.id).update({planned:true,coveredBy:left>0?d.name:"terminé"}));
    if(left<=0)toast(`${d.name} : déjà terminé`);return}
  if(f.id==="goalForm"){const target=parseFloat(val("gTarget"));if(isNaN(target))return;
    await write(()=>S.db.collection("goals").add({name:val("gName").trim(),target,saved:parseFloat(val("gSaved"))||0,deadline:val("gDeadline")||null,payer:val("gPayer"),place:val("gPlace").trim(),order:Date.now(),created:new Date().toISOString()}),"Objectif créé")}
  if(f.id==="planForm"){const m=parseFloat(val("pMargin"));const sp=parseFloat(val("pSplit"));if(isNaN(m)||isNaN(sp))return;
    await write(()=>S.db.doc("settings/main").update({margin:m,splitQ:Math.min(100,Math.max(0,sp))/100}),"Réglages enregistrés")}
  if(f.id==="budForm"){const c=val("bCat"),v=parseFloat(val("bAmt"))||0;const b={...(S.settings.budgets||{})};if(v>0)b[c]=v;else delete b[c];
    await write(()=>S.db.doc("settings/main").update({budgets:b}),"Budget mis à jour")}
  if(f.classList.contains("balForm")){const id=f.dataset.acc;const v=parseFloat(document.getElementById("bal-"+id).value.replace(",","."));if(isNaN(v))return;
    await write(()=>S.db.doc("accounts/"+id).update({balance:v,updatedAt:new Date().toISOString()}),"Solde mis à jour")}
});

/* ---------- données ---------- */
// clôture automatique : au premier passage d'un nouveau mois, le mois écoulé est figé dans l'historique
// suppression définitive des paiements terminés (le mois de la dernière échéance reste dans l'historique)
let purging=false;
async function purgeFinished(){
  if(purging||!S.db||!S.autoClosed||!S.monthsLoaded)return;purging=true;
  const pk=shiftM(CUR,-1);
  const done=S.recurring.filter(r=>r.until&&(r.until<pk||(r.until===pk&&S.months[pk]?.items)));
  for(const r of done){try{await S.db.doc("recurring/"+r.id).delete()}catch(_){}}
  if(done.length)toast(`${done.length} paiement${done.length>1?"s":""} terminé${done.length>1?"s":""} supprimé${done.length>1?"s":""}`);
  purging=false;
}
async function autoClose(){
  if(S.autoClosed||!S.db||!S.monthsLoaded||!S.recurring.length)return;S.autoClosed=true;
  const pk=shiftM(CUR,-1);
  if(!S.months[pk]?.items){const md=monthData(pk);
    if(md.items.length)try{await S.db.doc("months/"+pk).set({...(S.months[pk]||{}),label:mLabel(pk),rev:revOnly(pk),items:md.items.map(i=>({name:i.name,cat:i.cat,c:i.c,j:i.j,q:i.q})),source:"clôture automatique"})}catch(_){}}
  else if(PRIV()&&S.monthsRaw&&!S.monthsRaw[pk+"~"+S.me]){
    // mois déjà clôturé par l'autre : on y ajoute ses propres charges fixes
    const keep=S.months[pk];S.months[pk]={...keep,items:undefined};let md;try{md=monthData(pk)}finally{S.months[pk]=keep}
    const{mine}=window.BF.splitMonth({items:md.items,rev:revOnly(pk)},S.me);
    try{await S.db.doc("months/"+pk+"~"+S.me).set({...mine,items:mine.items||[]})}catch(_){}}
  purgeFinished();
}
// règle simple : sur les comptes de Quentin, les achats importés de certaines catégories sont partagés 50/50 (commun)
const SHARED_DEFAULT=["Courses","Restaurants","Loisirs"];
const sharedCats=()=>S.settings.sharedCats??SHARED_DEFAULT;
function applyShare(list){const sc=sharedCats();return list.map(e=>{if(e.coveredBy)return{...e,internal:true};const a=S.accounts.find(x=>x.id===e.account);
  // un choix fait à la main (ou par une règle du commerçant) n'est jamais remplacé par le partage automatique
  const auto=e.payer==="quentin"&&!e.payerSet&&!e.payerRule&&e.source!=="manuel"&&a&&ownerOf(a)==="quentin"&&sc.includes(e.cat);return auto?{...e,payer:"commun",payerAuto:true}:e})}
// estimation de la carte différée : moyenne des 2 derniers mois complets d'achats importés
const budgetCats=k=>new Set(S.recurring.filter(r=>r.active&&r.budget&&amtFor(r,k)>0).map(r=>r.cat));
function cardEst(a){const sq=S.settings.splitQ??.5;const by={};S.expenses.filter(e=>e.account===a.id&&!e.internal&&e.month<CUR&&!budgetCats(CUR).has(e.cat)).forEach(e=>{(by[e.month]=by[e.month]||[]).push(e)});
  const ms=Object.keys(by).filter(m=>by[m].length>=10).sort().slice(-2);if(!ms.length)return null;
  let amt=0,q=0;ms.forEach(m=>by[m].forEach(e=>{const v=+e.amount||0;amt+=v;q+=e.payer==="commun"?v*sq:e.payer==="quentin"?v:0}));return{amount:amt/ms.length,q:q/ms.length,months:ms}}
function subExpenses(){
  if(!S.db||S.expUnsub)return;
  if(S.expUnsub)S.expUnsub();
  S.expUnsub=S.db.collection("expenses").limit(1000).onSnapshot(s=>{S.expRaw=s.docs.map(d=>({id:d.id,...d.data()}));S.expenses=applyShare(S.expRaw);render();autoEndCredits();fixAmex();autoSeenLate();dropLogementEnv()},()=>{});
}
/* ---------- réglages : sauvegarde, invitation, apparence (nouvel écran) ---------- */
const SYNC={live:"Temps réel actif",online:"En ligne",offline:"Hors ligne : dernières données enregistrées",error:"Connexion perdue, nouvel essai…",init:"Connexion…"};
function syncBadge(){const el=document.getElementById("sync");if(!el)return;const s=S.syncStatus;const bad=s==="offline"||s==="error";el.hidden=!bad;el.textContent=s==="offline"?"Hors ligne":"Reconnexion…"}
const isEmptyDb=()=>S.db&&S.loadedOnce&&!S.recurring.length&&!S.accounts.length;
function jsonCounts(o){const n=k=>Array.isArray(o[k])?o[k].length:o[k]&&typeof o[k]==="object"?Object.keys(o[k]).length:0;
  return [[n("recurring"),"charge","charges"],[n("accounts"),"compte","comptes"],[n("months"),"mois","mois"],[n("goals"),"objectif","objectifs"],[n("expenses"),"dépense","dépenses"]].filter(x=>x[0]).map(([v,s,p])=>`${v} ${v>1?p:s}`).join(", ")+(o.settings?", réglages":"")}
function jsonBlock(){const ji=S.jsonImport;
  return `<label class="small" style="display:grid;gap:6px">Importer une sauvegarde (fichier budget-donnees.json)<input id="jFile" class="filein" type="file" accept=".json,application/json"></label>
    ${ji?ji.error?`<p class="notice small" style="margin-top:10px">${esc(ji.error)}</p>`:`<div class="alert" style="--ac:var(--accent);margin-top:10px"><span><b>${esc(ji.name)}</b> : ${esc(jsonCounts(ji.obj))}.<br>
      <span style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${isPend("j")?`<button class="btn" id="jGo" style="background:var(--bad);color:#fff;border-color:var(--bad)">Remplacer mes données ?</button>`:`<button class="btn primary" id="jGo">${isEmptyDb()?"Importer":"Remplacer mes données par ce fichier"}</button>`}<button class="btn ghost" id="jCancel">Annuler</button></span></span></div>`:""}`}
function firstRun(){if(!isEmptyDb()||S.view==="reglages")return "";
  return `<div class="card" style="border-color:var(--accent)"><h2>Première utilisation</h2><p class="small muted" style="margin:6px 0 12px">Importe le fichier <b>budget-donnees.json</b> (charges, comptes, revenus et réglages de l'appli précédente). Les dépenses réelles se réimportent ensuite à partir des relevés PDF.</p>${jsonBlock()}</div>`}
function vReglages(){
  const A=S.auth||{}, me=S.me, other=me==="juliette"?"quentin":"juliette";
  const mem=A.members||[], inv=A.invites||[], theme=localStorage.getItem("bf.theme")||"auto";
  const d=S.db&&S.db.dump?S.db.dump():null;
  return `
  <div class="card"><h2>Mon compte</h2>
    <div class="rows small" style="margin-top:10px">
      <div class="row"><span class="muted">Connecté avec</span><span style="overflow-wrap:anywhere;text-align:right">${esc(A.email||"—")}</span></div>
      <div class="row"><span class="muted">Je suis</span><span class="pill ${me==="juliette"?"j":"q"}">${PAYERS[me]||"—"}</span></div>
      ${window.BF_lock&&BF_lock.supported()?`<div class="row"><span class="muted">Face ID à l'ouverture<div class="small">sur ce téléphone, après 1 minute hors de l'appli</div></span><button class="btn small" id="faceT" aria-pressed="${BF_lock.enabled()}">${BF_lock.enabled()?"Activé":"Désactivé"}</button></div>`:""}
      <div class="row"><span class="muted">Thème rose ✿</span><button class="btn small" id="girlyT" aria-pressed="${isGirly()}">${isGirly()?"Activé":"Désactivé"}</button></div>
      ${amexKnown()?`<div class="row"><span class="muted">Amex gratuite jusqu'en<div class="small">${amexM("amexCancelled")?"carte annulée":"rappel pour l'annuler un mois avant"}</div></span>${amexM("amexCancelled")?`<span class="pill good">annulée</span>`:`<input id="amexFree" type="month" value="${esc(amexM("amexFreeUntil")||"")}" style="max-width:150px">`}</div>`:""}
      <div class="row"><span class="muted">Synchronisation</span><span>${SYNC[S.syncStatus]||"—"}</span></div>
    </div>
    ${A.signOut?(isPend("out")?`<button class="btn" id="sOut" style="margin-top:12px;background:var(--bad);color:#fff;border-color:var(--bad)">Se déconnecter ?</button>`:`<button class="btn" id="sOut" style="margin-top:12px">Se déconnecter</button>`):""}</div>
  <div class="card"><h2>Membres du foyer</h2>
    <div class="rows small" style="margin-top:10px">${mem.map(m=>`<div class="row"><span><span class="pill ${m.person==="juliette"?"j":"q"}">${PAYERS[m.person]}</span> <span style="overflow-wrap:anywhere">${esc(m.email||"")}</span></span>${m.email===A.email?`<span class="muted">toi</span>`:""}</div>`).join("")||`<div class="muted">Chargement…</div>`}
      ${inv.map(i=>`<div class="row"><span><span class="pill warn">invitation en attente</span> <span style="overflow-wrap:anywhere">${esc(i.email)}</span></span>${delBtn(`data-uninv="${esc(i.email)}"`,"i:"+i.email,"Retirer l'invitation")}</div>`).join("")}</div>
    ${mem.length<2?`<form class="form" id="invForm" style="margin-top:12px"><label>Inviter ${PAYERS[other]} (adresse e-mail)<input id="invEmail" type="email" inputmode="email" autocomplete="off" required placeholder="prenom@exemple.fr"></label><button class="btn primary" type="submit">Inviter</button></form>
      <p class="small muted" style="margin:8px 0 0">Ensuite, ${PAYERS[other]} installe l'appli et se connecte avec cette adresse : ${other==="juliette"?"elle":"il"} rejoint le foyer et voit les mêmes chiffres, en temps réel. Seuls ces deux comptes ont accès aux données.</p>`
      :`<p class="small muted" style="margin:8px 0 0">Le foyer est complet. Seuls ces deux comptes ont accès aux données, mises à jour en temps réel sur les deux téléphones.</p>`}</div>
  <div class="card"><h2>Sauvegarde</h2>
    <p class="small muted" style="margin:6px 0 12px">Importer remplace les charges, comptes, revenus et réglages par ceux du fichier, ainsi que les objectifs et les dépenses s'ils y figurent. Une liste vide dans le fichier ne supprime rien.</p>
    ${jsonBlock()}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;align-items:center"><button class="btn" id="jExport">Exporter une sauvegarde (JSON)</button>${d?`<span class="small muted">${esc(jsonCounts({...d,settings:d.settings.length?1:0}))}</span>`:""}</div>
    <p class="small muted" style="margin:10px 0 0">Pense à exporter une sauvegarde de temps en temps et à la garder dans Fichiers ou iCloud Drive.</p></div>
  <div class="card"><h2>Apparence</h2><div class="seg" role="group" aria-label="Thème" style="margin-top:10px">${[["auto","Automatique"],["light","Clair"],["dark","Sombre"]].map(([k,l])=>`<button data-theme="${k}" aria-pressed="${theme===k}">${l}</button>`).join("")}</div></div>
  <div class="card"><h3>À propos</h3><p class="small muted" style="margin:6px 0 10px">Version ${esc(window.BF_VERSION||"")}. Les relevés PDF sont lus sur le téléphone : ils ne sont envoyés nulle part. Seules les opérations retenues sont enregistrées dans votre base Supabase.</p>
    <button class="btn" id="appReload">Recharger l'appli</button></div>`;
}
function applyTheme(){const t=localStorage.getItem("bf.theme")||"auto";if(t==="auto")delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=t}
function normBackup(o){if(!o||typeof o!=="object"||Array.isArray(o))return null;
  const arr=v=>Array.isArray(v)?v:v&&typeof v==="object"?Object.entries(v).map(([id,x])=>({id,...x})):v;
  const out={settings:Array.isArray(o.settings)?(o.settings.find(x=>x&&x.id==="main")||null):o.settings||null};
  for(const c of["accounts","recurring","months","goals","expenses"])out[c]=arr(o[c]);
  if(out.settings&&typeof out.settings==="object"&&"id" in out.settings){const{id,...r}=out.settings;out.settings=r}
  if(!out.settings&&!(out.accounts||[]).length&&!(out.recurring||[]).length)return null;return out}
async function importBackup(o){
  const cur=S.db.dump(),put=[],del=[];
  for(const c of["accounts","recurring","months","goals","expenses"]){const list=o[c];if(!Array.isArray(list)||!list.length)continue;const ids=new Set();
    list.forEach((x,i)=>{if(!x||typeof x!=="object")return;const{id,...data}=x;const key=String(id??`${c}-${i}`);ids.add(key);put.push({collection:c,id:key,data})});
    cur[c].forEach(d=>{if(!ids.has(d.id))del.push({collection:c,id:d.id})})}
  if(o.settings)put.push({collection:"settings",id:"main",data:o.settings});
  if(del.length)await S.db.bulkDelete(del);
  await S.db.bulkSet(put);S._learn=null;
}
function exportBackup(){const d=S.db.dump();const st=(d.settings.find(x=>x.id==="main")||{});const{id:_,...settings}=st;
  const day=new Date().toISOString().slice(0,10);
  const out={exportedAt:day,source:"Budget du foyer (appli PWA)",notes:["Montants en euros. payer : commun (partagé 50/50), quentin ou juliette.","Sauvegarde complète : charges, comptes, mois, objectifs et dépenses importées."],
    settings,accounts:d.accounts,recurring:d.recurring,months:d.months,goals:d.goals,expenses:d.expenses};
  const name=`budget-foyer-sauvegarde-${day}.json`,blob=new Blob([JSON.stringify(out,null,1)],{type:"application/json"});
  const file=typeof File==="function"?new File([blob],name,{type:"application/json"}):null;
  if(file&&matchMedia("(pointer:coarse)").matches&&navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:name}).then(markExport).catch(()=>{});return}
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);markExport()}
const markExport=()=>write(()=>S.db.doc("settings/main").update({lastExport:new Date().toISOString().slice(0,10)}),"Sauvegarde exportée");
main.addEventListener("click",async e=>{
  const t=e.target.closest("button");if(!t)return;
  if(t.dataset.theme){localStorage.setItem("bf.theme",t.dataset.theme);applyTheme();render();return}
  if(t.id==="jExport"){exportBackup();return}
  if(t.id==="revPrev"){for(const[W,id]of[["q","revQ"],["j","revJ"]]){const el=document.getElementById(id);if(el&&!el.value&&t.dataset[W]!=="")el.value=t.dataset[W]}t.textContent="Montants repris : vérifie puis touche Enregistrer";t.disabled=true;return}
  if(t.id==="jCancel"){S.jsonImport=null;S.pending=null;render();return}
  if(t.id==="jGo"){if(!isEmptyDb()&&!isPend("j")){askConfirm("j");return}S.pending=null;const o=S.jsonImport.obj;t.disabled=true;t.textContent="Import en cours…";
    if(await write(()=>importBackup(o),"Sauvegarde importée")){S.jsonImport=null}render();return}
  if(t.id==="sOut"){if(!isPend("out")){askConfirm("out");return}S.pending=null;S.auth.signOut();return}
  if(t.dataset.uninv){if(!isPend("i:"+t.dataset.uninv)){askConfirm("i:"+t.dataset.uninv);return}S.pending=null;
    try{await S.auth.cancelInvite(t.dataset.uninv);toast("Invitation retirée")}catch(_){toast("Échec, réessaie.")}render();return}
  if(t.id==="appReload"){try{const r=await navigator.serviceWorker?.getRegistration();await r?.update()}catch(_){}location.reload();return}
});
main.addEventListener("change",async e=>{const t=e.target;
  if(t.id==="amexFree"){const v=/^\d{4}-\d{2}$/.test(t.value)?t.value:null;await write(()=>S.db.doc(mineDoc()).update({amexFreeUntil:v}),v?`Rappel noté : ${mLabel(shiftM(v,-1)).toLowerCase()}`:"Rappel retiré");return}
  if(t.id==="jFile"&&t.files.length){const f=t.files[0];let o=null;try{o=normBackup(JSON.parse(await f.text()))}catch(_){}
    S.jsonImport=o?{name:f.name,obj:o}:{error:"Ce fichier n'est pas une sauvegarde du budget (fichier JSON attendu : budget-donnees.json)."};S.pending=null;render()}});
main.addEventListener("submit",async e=>{const f=e.target;
  if(f.id==="invForm"){const email=document.getElementById("invEmail").value.trim();if(!email||!S.auth.invite)return;
    try{const who=await S.auth.invite(email);toast(`Invitation enregistrée pour ${PAYERS[who]||email}`)}catch(err){toast(err.message||"Échec de l'invitation")}render()}});

/* ---------- démarrage : Supabase (db.js) au lieu de window.claude ---------- */
// pendant la saisie dans un champ, les mises à jour venant de l'autre téléphone attendent la fin de la saisie
const typing=()=>{const a=document.activeElement;return !!(a&&main.contains(a)&&a.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea'))};
// après un formulaire validé avec « Entrée », sa propre mise à jour s'affiche même si le champ garde le focus
const holdSync=()=>{if(S.allowOnce){S.allowOnce=false;return false}return typing()};
document.addEventListener("focusout",()=>setTimeout(()=>{if(S.db&&S.db.flush&&!typing())S.db.flush()},350));
/* ---------- banques en direct (Enable Banking, via la fonction Supabase « bank ») ---------- */
S.bank={links:[],loaded:false,banks:null,pick:false,q:"",busy:"",err:"",msg:""};
const bankOn=()=>!!(S.auth&&S.auth.bank);
const BANK_RET=()=>location.origin+location.pathname;
const bkName=l=>`${esc(l.aspsp_name)}${l.label?` · ${esc(l.label)}`:""}${l.iban_tail?` <span class="muted">··${esc(l.iban_tail)}</span>`:""}`;
const bkDays=l=>l.valid_until?Math.floor((new Date(l.valid_until)-Date.now())/864e5):null;
async function bankCall(action,body){if(!bankOn())throw new Error("Connexion bancaire indisponible.");return await S.auth.bank(action,body)}
async function bankLoad(auto=true){if(!bankOn())return;try{const r=await bankCall("list");S.bank.links=r.links||[];S.bank.loaded=true;S.bank.off="";render();if(auto)setTimeout(bankAuto,400)}catch(e){S.bank.loaded=true;S.bank.off=e.message||String(e);if(S.view==="banques")render()}}
// compte de l'appli correspondant : même numéro de compte, sinon un seul compte qui porte le nom de la banque
function bankGuess(l){const used=new Set(S.bank.links.map(x=>x.account_id).filter(Boolean));
  if(l.acct_no){const a=S.accounts.find(a=>(a.numbers||[]).includes(l.acct_no));if(a)return a.id}
  const b=norm(l.aspsp_name).replace(/bank|banque/g,"").trim().split(" ")[0].slice(0,5);if(!b)return null;
  const c=S.accounts.filter(a=>!used.has(a.id)&&(norm(a.name)+" "+norm(a.id)).includes(b));return c.length===1?c[0].id:null}
document.addEventListener("visibilitychange",async()=>{if(document.visibilityState!=="visible"||!bankOn()||S.bank.busy)return;
  if(await bankPickup())return;if(S.bank.loaded)bankLoad()});
function bankAlerts(){if(!S.bank.links.length)return[];const out=[];const by={};
  for(const l of S.bank.links.filter(l=>l.account_id&&l.account_id!=="-")){const d=bkDays(l);if(d!=null&&d<=14)by[l.aspsp_name]=Math.min(by[l.aspsp_name]??99,d)}
  for(const[n,d]of Object.entries(by))out.push([d<0?"bad":"warn",`<b>Accord ${esc(n)} ${d<0?"expiré":`à renouveler d'ici ${d} jour${d>1?"s":""}`}</b> : sans lui, la synchronisation s'arrête. <button class="btn small" data-go="banques" style="margin-left:4px">Renouveler</button>`]);
  return out}
/* ---------- PayPal : paiements en 4 fois retrouvés dans le compte PayPal, ajoutés au Prévisionnel ---------- */
const isPP=l=>/paypal/i.test(l&&l.aspsp_name||"");
const mineDoc=()=>PRIV()?"settings/me~"+S.me:"settings/main";
// « à qui » appris par commerçant (Chronodrive → Commun) : gardé dans les réglages de chacun
const payRules=()=>((PRIV()?S.mine:S.settings)||{}).payerRules||{};
// échéances « PayPal Inc. » de même montant à environ un mois d'écart ; l'achat d'origine vaut 4 échéances, le même jour que la première
function pp4xPlans(ops,today=new Date().toISOString().slice(0,10)){
  const isInst=o=>o.amount<0&&/paypal/i.test(o.label+" "+(o.extra||""));
  const days=(a,b)=>(new Date(b)-new Date(a))/864e5;
  const inst=ops.filter(isInst).map(o=>({d:o.date,a:Math.round(-o.amount*100)/100})).sort((x,y)=>x.d.localeCompare(y.d));
  const buys=ops.filter(o=>o.amount<0&&!isInst(o)).map(o=>({d:o.date,a:-o.amount,n:o.label||o.extra||""}));
  const series=[];
  for(const o of inst){const s=series.find(s=>s.list.length<4&&Math.abs(s.a-o.a)<=0.021&&(g=>g>=20&&g<=40)(days(s.list[s.list.length-1].d,o.d)));
    if(s)s.list.push(o);else series.push({a:o.a,list:[o]})}
  const out=[];
  for(const s of series){const first=s.list[0],last=s.list[s.list.length-1];
    const buy=buys.find(b=>Math.abs(b.a-4*first.a)<=0.06&&Math.abs(days(b.d,first.d))<=3);
    if(!buy&&s.list.length<2)continue;           // un montant isolé : pas forcément un 4 fois
    const left=4-s.list.length;if(left<=0)continue;
    if(days(last.d,today)>45)continue;            // plus rien depuis longtemps : déjà soldé ou abandonné
    const end=new Date(new Date(last.d).getTime()+left*30*864e5).toISOString().slice(0,7);
    out.push({id:"pp4x-"+first.d.replace(/-/g,"")+"-"+Math.round(first.a*100),a:first.a,dates:s.list.map(x=>x.d),start:first.d,from:first.d.slice(0,7),until:end,day:+first.d.slice(8),paid:s.list.length,left,
      name:buy?String(buy.n).replace(/\s+(s\.?a\.?r\.?l\.?|sas|sa|inc\.?|ltd|limited|bv|gmbh)\b\.?/ig,"").trim().slice(0,40):"",total:buy?Math.round(buy.a*100)/100:Math.round(first.a*4*100)/100})}
  return out}
async function pp4xApply(plans){
  const seen={...(S.settings.ppSeen||{}),...((S.mine&&S.mine.ppSeen)||{})};const added=[];
  for(const p of plans){
    if(seen[p.id]||S.recurring.some(r=>r.id===p.id))continue;
    // déjà saisi à la main : une ligne de crédit active du même montant
    if(S.recurring.some(r=>r.active&&!finished(r)&&isCredit(r)&&Math.abs((+r.amount||0)-p.a)<=0.05))continue;
    const rec={name:p.name?p.name+" (PayPal 4X)":"PayPal 4X",cat:"Crédits & dettes",amount:p.a,payer:S.me||"quentin",account:null,active:true,day:p.day,from:p.from,until:p.until,installments:4,match:["paypal"],auto:"paypal",note:`Achat de ${eur(p.total)} le ${p.start.split("-").reverse().join("/")}`,order:Date.now()+added.length};
    try{await S.db.doc("recurring/"+p.id).set(rec);await S.db.doc(mineDoc()).update({ppSeen:{[p.id]:1}});added.push({...rec,id:p.id})}catch(_){}}
  return added}
async function pp4xSync(links){const B=S.bank,out=[];
  for(const l of links){B.busy="Lecture : PayPal (paiements en 4 fois)…";render();
    try{const r=await bankCall("sync",{id:l.id,from:new Date(Date.now()-(l.last_sync?150:365)*864e5).toISOString().slice(0,10)});l.last_sync=new Date().toISOString();
      const plans=pp4xPlans(r.ops||[]);out.push(...await pp4xApply(plans));
      // échéances vues chez PayPal : la ligne du Prévisionnel est cochée « passée » pour ce mois
      const seenOps=[];for(const p of plans)for(const d of p.dates||[]){if(S.recurring.some(x=>x.id===p.id)||out.some(x=>x.id===p.id))seenOps.push({recId:p.id,date:d,amount:p.a})}
      if(seenOps.length)await recordSeen([{acc:null,ops:seenOps}])}
    catch(e){B.err=(B.err?B.err+" · ":"")+"PayPal : "+e.message}}
  if(out.length){const m=`PayPal : ${out.length} paiement${out.length>1?"s":""} en 4 fois ajouté${out.length>1?"s":""} au Prévisionnel (${out.map(r=>r.name==="PayPal 4X"?eur(r.amount)+" par mois":r.name.replace(" (PayPal 4X)","")).join(", ")}).`;toast(m);B.msg=m}
  return out}
// aperçu des opérations d'un compte relié, sans rien importer (pour voir ce que la banque partage)
function bkPeek(pk){if(pk.err)return `<p class="notice small" style="margin-top:8px">${esc(pk.err)}</p>`;
  return `<p class="small muted" style="margin:8px 0 4px">${pk.ops.length} opération${pk.ops.length>1?"s":""} depuis le ${new Date(pk.from).toLocaleDateString("fr-FR")}${pk.balance?` · solde ${eur(pk.balance.v)}`:""}. Rien n'est importé.</p>
    <div class="rows small">${pk.ops.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,60).map(o=>`<div class="row"><span><span class="num muted">${dmy(o.date)}</span> ${esc(o.label)}${o.extra?` <span class="muted">· ${esc(o.extra)}</span>`:""}</span><span class="amt" style="color:${o.amount>0?"var(--good)":"inherit"}">${eur(o.amount)}</span></div>`).join("")||`<div class="row"><span class="muted">Aucune opération partagée.</span></div>`}</div>`}
function vBank(){if(!bankOn())return "";const B=S.bank;
  const ready=B.links.filter(l=>(l.account_id&&l.account_id!=="-")||isPP(l));
  const opts=l=>`<option value="">Choisir le compte…</option>${S.accounts.map(a=>`<option value="${a.id}"${l.account_id===a.id?" selected":""}>${esc(a.name)}</option>`).join("")}<option value="+">+ Nouveau compte « ${esc(l.aspsp_name)} »</option><option value="-"${l.account_id==="-"?" selected":""}>Ne pas importer</option>`;
  const last=ready.map(l=>l.last_sync).filter(Boolean).sort().pop();
  const banks=B.pick&&B.banks?B.banks.filter(b=>!B.q||norm(b.name).includes(norm(B.q))).slice(0,40):[];
  return `<div class="card" id="bankCard"><div class="head"><h2>Banques en direct</h2>${last?`<span class="small muted">synchro ${new Date(last).toLocaleDateString("fr-FR",{day:"numeric",month:"short"})} à ${new Date(last).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}</span>`:""}</div>
    ${B.off&&!B.links.length?`<p class="notice small" style="margin-top:8px">${esc(B.off)}</p>`:""}
    ${!B.links.length&&!B.off?`<p class="small muted" style="margin:6px 0 0">Relie BoursoBank ou Revolut pour récupérer les opérations sans exporter de relevé. Lecture seule : l'appli ne peut faire aucun virement. Il faut renouveler l'accord avec la banque tous les 3 à 6 mois.</p>`:""}
    ${B.links.length?`<div class="rows small" style="margin-top:10px">${B.links.map(l=>{const d=bkDays(l);return `<div class="bkrow"><div><b>${bkName(l)}</b>
        <div class="${d!=null&&d<0?"bad-t":d!=null&&d<=14?"warn-t":"muted"}">${d==null?"":d<0?"accord expiré":`accord jusqu'au ${new Date(l.valid_until).toLocaleDateString("fr-FR")}`}</div></div>
        <div class="bkctl">${isPP(l)&&(!l.account_id||l.account_id==="-")?`<span class="small muted" style="flex:1">Sert à suivre les paiements en 4 fois : ils sont ajoutés au Prévisionnel. Rien d'autre n'est importé.</span>`:`<select data-bkmap="${l.id}" aria-label="Compte de l'appli pour ${esc(l.aspsp_name)}">${opts(l)}</select>`}
        ${d!=null&&d<=14?`<button class="btn small" data-bkrenew="${esc(l.aspsp_name)}" data-bkc="${esc(l.aspsp_country||"FR")}">Renouveler</button>`:""}
        ${delBtn(`data-bkdel="${l.id}"`,"bk:"+l.id,"Retirer "+l.aspsp_name)}</div>
        ${!l.account_id||l.account_id==="-"?`<div style="grid-column:1/-1;margin-top:6px"><button class="btn small" data-bkpeek="${l.id}" ${B.busy?"disabled":""}>${B.peek&&B.peek.id===l.id?"Masquer les opérations":"Voir les opérations (sans importer)"}</button></div>`:""}
        ${B.peek&&B.peek.id===l.id?`<div style="grid-column:1/-1">${bkPeek(B.peek)}</div>`:""}</div>`}).join("")}</div>`:""}
    ${B.links.some(l=>!l.account_id&&!isPP(l))?`<p class="small" style="margin-top:8px;color:var(--warn)">Choisis le compte de l'appli pour chaque compte bancaire (ou « Ne pas importer »).</p>`:""}
    ${B.err?`<p class="notice small" style="margin-top:10px">${esc(B.err)}</p>`:""}${B.msg?`<p class="small" style="margin-top:10px;color:var(--good)">${esc(B.msg)}</p>`:""}
    ${B.busy?`<p class="small muted" style="margin-top:10px">${esc(B.busy)}</p>`:""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      ${ready.length?`<button class="btn primary" id="bkSync" ${B.busy?"disabled":""}>Synchroniser</button>`:""}
      ${B.off&&!B.links.length?"":`<button class="btn" id="bkAdd" ${B.busy?"disabled":""}>${B.pick?"Fermer":"Relier une banque"}</button>`}</div>
    ${B.pick?`<div style="margin-top:12px"><label class="small">Banque<input id="bkQ" type="search" placeholder="BoursoBank, Revolut…" value="${esc(B.q)}" autocomplete="off"></label>
      <div class="bklist">${B.banks?banks.map(b=>`<button class="btn" data-bkstart="${esc(b.name)}" data-bkc="${esc(b.country)}" data-bkdays="${b.maxDays||""}">${esc(b.name)}</button>`).join("")||`<p class="small muted">Aucune banque trouvée.</p>`:`<p class="small muted">Chargement de la liste…</p>`}</div>
      <p class="small muted" style="margin-top:8px">Tu vas être redirigé vers ta banque pour donner ton accord, puis ramené ici.</p></div>`:""}
  </div>`}
async function bankStart(name,country,days){const state=(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now());
  S.bank.busy="Ouverture de "+name+"…";S.bank.err="";render();
  try{const r=await bankCall("start",{bank:name,country,days:+days||180,state,redirect:BANK_RET()});
    localStorage.setItem("bf.bankPending",JSON.stringify({state,bank:name,country,t:Date.now()}));location.href=r.url}
  catch(e){S.bank.busy="";S.bank.err=e.message;render()}}
// retour de la banque : ?code=…&state=… (ou ?error=…)
const bankPend=()=>{try{return JSON.parse(localStorage.getItem("bf.bankPending")||"null")}catch(_){return null}};
async function bankReturn(){const q=new URLSearchParams(location.search);if(!q.has("code")&&!q.has("error"))return;
  // retour de la banque dans l'appli elle-même (sinon, la page Safari le dépose dans Supabase et l'appli le reprend : bankPickup)
  // Sans risque : seul le foyer, via la fonction bank et sa clé, peut ouvrir une liaison pour cette application ; un code venu d'ailleurs est refusé par Enable Banking.
  const pend=bankPend();history.replaceState(null,"",location.pathname+location.hash);
  await bankFinish(pend&&pend.state===q.get("state")?pend:null,q.get("code"),q.has("error")?(q.get("error_description")||q.get("error")):null)}
// la banque a répondu dans Safari : la réponse attend dans Supabase, on la reprend au retour dans l'appli
async function bankPickup(){const pend=bankPend();if(!pend||!S.auth.bankTake||S.bank.busy)return false;
  if(Date.now()-(+pend.t||0)>36e5){localStorage.removeItem("bf.bankPending");return false}
  let r=null;try{r=await S.auth.bankTake(pend.state)}catch(_){return false}
  if(!r)return false;
  await bankFinish(pend,r.code,r.code?null:(r.error||"refusé"));return true}
async function bankFinish(pend,code,error){
  localStorage.removeItem("bf.bankPending");
  S.view="banques";S.bank.pick=false;S.bank.err="";S.bank.msg="";
  const name=pend?pend.bank:"";
  if(error||!code){S.bank.err=`Liaison${name?" avec "+name:""} annulée${error&&!/^(access_denied|refusé)$/i.test(error)?` : ${error}`:"."}`;render();return}
  S.bank.busy=`Finalisation de la liaison${name?" avec "+name:""}…`;render();
  try{const r=await bankCall("finish",{code,bank:name,country:pend?.country||"FR"});await bankLoad(false);
    for(const l of r.links||[]){const cur=S.bank.links.find(x=>x.id===l.id);if(cur&&!cur.account_id){const g=bankGuess(cur);if(g){const m=await bankCall("map",{id:cur.id,account:g});Object.assign(cur,m.link)}}}
    const n=(r.links||[]).length,bk=name||(r.links||[])[0]?.aspsp_name||"Banque";
    S.bank.msg=`${bk} relié : ${n} compte${n>1?"s":""}.${S.bank.links.some(l=>!l.account_id)?"":" Tu peux synchroniser."}`}
  catch(e){S.bank.err=/code|invalid|expired|used/i.test(e.message)?"Ce retour de banque a déjà été utilisé ou a expiré : recommence la liaison (Relier une banque).":e.message}
  S.bank.busy="";render()}
// la banque limite les lectures par jour : après un refus, la synchro automatique laisse cette liaison au repos 12 h
const bkBusyKey=id=>"bf.bkRefus."+id,bkRested=l=>{let t=0,a=0;try{t=+localStorage.getItem(bkBusyKey(l.id))||0;a=+localStorage.getItem("bf.bkAuto."+l.id)||0}catch(_){}return Date.now()-t>12*36e5&&Date.now()-a>6*36e5};
async function bankSync(auto=false){const B=S.bank;const ready=B.links.filter(l=>l.account_id&&l.account_id!=="-"&&S.accounts.some(a=>a.id===l.account_id)&&(!auto||bkRested(l)));
  const pp=B.links.filter(l=>isPP(l)&&(!l.account_id||l.account_id==="-")&&(bkDays(l)==null||bkDays(l)>=0));if(!ready.length&&!pp.length)return;
  B.busy=auto?"Synchronisation automatique…":"Lecture des comptes…";B.err="";B.msg="";if(!auto){S.import=null;S.importDone=null}render();
  const groups=[],errs=[];S._learn=learnedCats();
  for(const l of ready){B.busy=`Lecture : ${l.aspsp_name}${l.label?" · "+l.label:""}…`;render();
    // depuis la dernière synchro (avec 10 jours de recouvrement : les doublons sont écartés), sinon 90 jours
    // et toujours depuis le début du mois (moins quelques jours) : chaque prélèvement du mois est revu, les doublons sont écartés
    const som=new Date(CUR+"-01T00:00:00");som.setDate(som.getDate()-5);
    const from=new Date(l.last_sync?Math.min(Date.now()-10*864e5,new Date(l.last_sync)-10*864e5,som.getTime()):Date.now()-90*864e5).toISOString().slice(0,10);
    try{localStorage.setItem("bf.bkAuto."+l.id,String(Date.now()))}catch(_){}
    try{const acc=S.accounts.find(a=>a.id===l.account_id);const r=await bankCall("sync",{id:l.id,from,pending:!!(acc&&acc.deferredCard)});
      const ops=r.ops||[];if(acc&&acc.deferredCard){let old=[];
        // première fois : on remonte 4 mois pour retrouver les prélèvements de la carte (moyenne, mois sans détail)
        if(!acc.debits){try{old=(await bankCall("sync",{id:l.id,from:new Date(Date.now()-85*864e5).toISOString().slice(0,10)})).ops||[]}catch(_){}}
        await keepCardInfo(acc,old.concat(ops),r.pending,l.id)}const credits=ops.filter(o=>o.amount>0).reduce((s,o)=>s+o.amount,0);
      groups.push({cardLink:!!(acc.deferredCard&&((r.pending||[]).length||/carte|card|\bcb\b/i.test(l.label||""))),acc:acc.id,known:true,title:l.aspsp_name+" en direct",period:`${/carte|card|cb\b/i.test(l.label||"")?"carte · ":""}depuis le ${from.split("-").reverse().join("/")}`,check:null,credits,
        bal:balAfter(r.balance,ops,acc),inc:ops.filter(o=>o.amount>0),ops:ops.filter(o=>o.amount<0).map(o=>classify(acc,o.date,o.label,o.extra,Math.round(-o.amount*100)/100))});
      l.last_sync=new Date().toISOString()}
    catch(e){if(/ne répond pas|limite/i.test(e.message||""))try{localStorage.setItem(bkBusyKey(l.id),String(Date.now()))}catch(_){}
      if(!auto)errs.push(`${l.aspsp_name}${l.label?" · "+l.label:""} : ${e.message}`)}}
  // carte + compte reliés à la même fiche : le « solde » de la liaison carte est l'encours (négatif), pas le solde du compte
  for(const a of S.accounts.filter(a=>a.deferredCard)){const gs=groups.filter(g=>g.acc===a.id&&g.bal);if(gs.length>1){const best=gs.reduce((m,g)=>g.bal.v>m.bal.v?g:m);gs.forEach(g=>{if(g!==best)g.bal=null})}
    else if(gs.length===1&&gs[0].cardLink)gs[0].bal=null}
  for(const g of groups){const a=S.accounts.find(x=>x.id===g.acc);g.balNewer=!!(g.bal&&(!a||!a.updatedAt||g.bal.date>=String(a.updatedAt).slice(0,10)))}
  await markDuplicates(groups);
  B.busy="";B.err=errs.join(" · ");
  if(pp.length)await pp4xSync(pp);B.busy="";
  if(!groups.length){render();return}
  if(auto){const r=await doImport({groups,errs:[]});if(r.n)toast(`Banque : ${r.n} nouvelle${r.n>1?"s":""} opération${r.n>1?"s":""} importée${r.n>1?"s":""}`);B.msg=`Synchro automatique : ${r.n?r.n+" nouvelle"+(r.n>1?"s":"")+" opération"+(r.n>1?"s":""):"rien de nouveau"}.`;render();return}
  S.import={groups,errs:[]};
  if(!S.reviewImport){S.importing=2;render();S.importDone=await doImport(S.import);S.import=null}
  else await recordSeen(groups);
  S.importing=false;render();(document.getElementById("impGo")||document.getElementById("impClose"))?.scrollIntoView({block:"nearest"})}
main.addEventListener("click",async e=>{const t=e.target.closest("button");if(!t||!bankOn())return;
  if(t.id==="bkAdd"){S.bank.pick=!S.bank.pick;S.bank.err="";render();
    if(S.bank.pick&&!S.bank.banks){try{S.bank.banks=(await bankCall("banks",{country:"FR"})).banks||[];
      // les banques du foyer en premier
      const top=b=>/bourso|revolut|hello/i.test(b.name)?0:1;S.bank.banks.sort((a,b)=>top(a)-top(b)||a.name.localeCompare(b.name))}catch(err){S.bank.pick=false;S.bank.err=err.message}render()}return}
  if(t.dataset.bkstart){bankStart(t.dataset.bkstart,t.dataset.bkc||"FR",t.dataset.bkdays);return}
  if(t.dataset.bkrenew){const b=(S.bank.banks||[]).find(x=>x.name===t.dataset.bkrenew);bankStart(t.dataset.bkrenew,t.dataset.bkc||"FR",b?.maxDays);return}
  if(t.id==="bkSync"){bankSync();return}
  if(t.dataset.bkpeek){const id=t.dataset.bkpeek,B=S.bank;if(B.peek&&B.peek.id===id){B.peek=null;render();return}
    const from=new Date(Date.now()-365*864e5).toISOString().slice(0,10);B.busy="Lecture des opérations…";B.err="";render();
    try{const r=await bankCall("sync",{id,from});B.peek={id,ops:r.ops||[],balance:r.balance,from:r.from||from}}
    catch(e){try{const r=await bankCall("sync",{id});B.peek={id,ops:r.ops||[],balance:r.balance,from:r.from}}catch(e2){B.peek={id,err:e2.message||String(e2)}}}
    B.busy="";render();return}
  if(t.dataset.bkdel){const id=t.dataset.bkdel;if(!isPend("bk:"+id)){askConfirm("bk:"+id);return}S.pending=null;
    try{await bankCall("remove",{id});S.bank.links=S.bank.links.filter(l=>l.id!==id);toast("Compte bancaire retiré")}catch(err){S.bank.err=err.message}render();return}
});
main.addEventListener("click",async e=>{const t=e.target.closest("[data-incset]");if(!t)return;const W=t.dataset.incset,k=t.dataset.k;const o=((S.months[k]||{}).inc||{})[W];if(!o)return;
  t.disabled=true;if(await write(()=>S.db.doc("months/"+k).update({rev:{[W]:o.a}}),`Revenu de ${mLabel(k).toLowerCase()} enregistré`))
    await write(()=>S.db.doc(PRIV()?"settings/me~"+S.me:"settings/main").update({salaryKey:{[W]:mKey(o.l)}}))});
// synchro automatique : à l'ouverture et au retour dans l'appli, au plus toutes les 3 h (les banques limitent le nombre de lectures)
async function bankAuto(){const B=S.bank;if(!bankOn()||B.busy||S.import||S.importing||S.reviewImport||navigator.onLine===false||(S.auth&&S.auth.offline))return;
  const ready=B.links.filter(l=>((l.account_id&&l.account_id!=="-")||isPP(l))&&(bkDays(l)==null||bkDays(l)>=0));if(!ready.length)return;
  const newest=Math.min(...ready.map(l=>l.last_sync?new Date(l.last_sync).getTime():0));
  let mine=0;try{mine=+localStorage.getItem("bf.bankAuto")||0}catch(_){}
  if(Date.now()-newest<5*6e4||Date.now()-mine<5*6e4)return;
  try{localStorage.setItem("bf.bankAuto",String(Date.now()))}catch(_){}
  await bankSync(true)}
main.addEventListener("change",async e=>{const t=e.target;if(!t.dataset.bkmap)return;
  if(t.value==="+"){const l=S.bank.links.find(x=>x.id===t.dataset.bkmap);const joint=/joint|commun/i.test(l&&l.label||"");
    const id=norm((l&&l.aspsp_name)||"compte").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,20)+"-"+Math.random().toString(36).slice(2,6);
    const ok=await write(()=>S.db.doc("accounts/"+id).set({name:(l&&l.aspsp_name)||"Nouveau compte",bank:(l&&l.aspsp_name)||"",kind:joint?"joint":"perso",owner:joint?"commun":(S.me||"quentin"),order:Date.now()}),`Compte « ${(l&&l.aspsp_name)||""} » créé`);
    if(!ok){render();return}t.dataset.newacc=id}
  const accV=t.value==="+"?t.dataset.newacc:t.value;
  try{const r=await bankCall("map",{id:t.dataset.bkmap,account:accV||null});const l=S.bank.links.find(x=>x.id===t.dataset.bkmap);if(l)Object.assign(l,r.link);toast(t.value==="-"?"Ce compte ne sera pas importé":"Compte associé")}catch(err){S.bank.err=err.message}render()});
main.addEventListener("input",e=>{if(e.target.id!=="bkQ")return;S.bank.q=e.target.value;const pos=e.target.selectionStart;render();const el=document.getElementById("bkQ");if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch(_){}}});
applyTheme();
render();
(async()=>{
  let ctx=null;
  try{ctx=await window.BF.start()}catch(e){console.error(e);const el=document.getElementById("offline");el.textContent="Connexion impossible. Vérifie internet puis rouvre l'appli.";el.hidden=false;return}
  if(!ctx)return;
  const db=ctx.db;S.db=db;S.auth=ctx;S.me=ctx.me;applyGirly();
  db.hold=holdSync;db.onStatus=s=>{S.syncStatus=s;syncBadge()};S.syncStatus=ctx.offline?"offline":db.status;syncBadge();
  if(ctx.offline){const el=document.getElementById("offline");el.textContent="Hors ligne : affichage des dernières données enregistrées sur ce téléphone. Les modifications seront possibles au retour du réseau.";el.hidden=false}
  if(ctx.loadMembers)ctx.loadMembers().then(()=>{if(S.view==="reglages")render()}).catch(()=>{});
  if(ctx.bank&&!ctx.offline){if(/[?&](code|error)=/.test(location.search))bankReturn();else bankPickup().then(t=>{if(!t)bankLoad()})}
  db.collection("recurring").onSnapshot(s=>{S.recurring=s.docs.map(d=>({id:d.id,...d.data()}));S.loadedOnce=true;render();autoClose();purgeFinished()},()=>{});
  db.collection("goals").onSnapshot(s=>{S.goals=s.docs.map(d=>({id:d.id,...d.data()}));render()},()=>{});
  db.collection("accounts").onSnapshot(s=>{S.accounts=s.docs.map(d=>({id:d.id,...d.data()}));render()},()=>{});
  db.collection("months").onSnapshot(s=>{S.monthsRaw=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]));S.months=window.BF.mergeMonths(s.docs);S.monthsLoaded=true;render();autoClose()},()=>{});
  db.doc("settings/me~"+S.me).onSnapshot(s=>{S.mine=s.exists?s.data():{};render()},()=>{});
  db.doc("settings/main").onSnapshot(s=>{if(s.exists)S.settings={splitQ:.5,budgets:{},...s.data()};if(S.expRaw)S.expenses=applyShare(S.expRaw);render()},()=>{});
  subExpenses();
})();
