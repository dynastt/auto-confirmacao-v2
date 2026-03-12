(function(){
'use strict';
if(document.getElementById('__caba__')) return;

// ═══ CONFIG ══════════════════════════════════════════
const CFG = {
  API: 'https://gestao-ativos-api.magazineluiza.com.br',
  ORIGIN: '0038',
  // Google Apps Script URL
  SHEETS_URL: 'https://script.google.com/macros/s/AKfycbyY-DS7SEs6zc96rUNSbR5pE4JyuYLgb8fdX3NQpW6siCRjUsiZ4RN0zIPnC16qL0nxEQ/exec',
  // Polling interval (ms)
  POLL_INTERVAL: 15000,
  // CDs conhecidos (dinâmico, mas exibe esses por padrão)
  CDS_PADRAO: [50, 94, 300, 350, 550, 590, 991, 1100, 1800, 2500, 2900, 5200],
  // Branch do admin
  ADMIN_BRANCH: 38,
  // Modo simulação — muda pra testar como se fosse outro CD
  // false = usa branch real do token | número = simula esse CD
  SIMULAR_CD: false,
};

// ═══ TOKEN + USERNAME ════════════════════════════════
let _tok=null,_tokTs=0,_tokExp=null;
let _tokenRenovando=false;
let _tokenSessaoExpirou=false;
let _tokenUltimoErro=0;
let _userName=null;
let _userBranch=null;
let _userLogin=null;
let _userFullName=null;

function extractUserFromToken(token){
  try{
    const p=(token||'').replace('Bearer ','').split('.');
    if(p.length!==3)return null;
    const pl=JSON.parse(atob(p[1]));
    if(pl.exp)_tokExp=pl.exp*1000;
    _userBranch=pl.branch||null;
    _userLogin=(pl.login||pl.preferred_username||'').toUpperCase();
    _userFullName=pl.name||'';
    return pl.name||pl.nome||pl.given_name||pl.preferred_username||pl.sub||pl.email||null;
  }catch{return null;}
}

const NOMES_ACENTOS={
  'joao':'João','jose':'José','maria':'Maria','antonio':'Antônio',
  'marcos':'Marcos','ana':'Ana','paulo':'Paulo','sebastiao':'Sebastião',
  'fabricio':'Fabrício','vinicius':'Vinícius','vitor':'Vítor',
  'vitoria':'Vitória','patricia':'Patrícia','leticia':'Letícia','lucio':'Lúcio',
  'ines':'Inês','helia':'Hélia','beatriz':'Beatriz','regis':'Régis',
  'sergio':'Sérgio','monica':'Mônica','andreia':'Andréia','everton':'Éverton',
  'emerson':'Émerson','edson':'Édson','gabriel':'Gabriel','henrique':'Henrique',
  'guilherme':'Guilherme','caio':'Caio','julio':'Júlio','celia':'Célia',
  'valeria':'Valéria','debora':'Débora','barbara':'Bárbara','claudia':'Cláudia',
  'flavio':'Flávio','marcio':'Márcio','luciana':'Luciana','cesar':'César',
  'eugenio':'Eugênio','rodrigo':'Rodrigo','cristiano':'Cristiano'
};
function accentuateName(r){if(!r)return r;return NOMES_ACENTOS[r.toLowerCase()]||r.charAt(0).toUpperCase()+r.slice(1);}
function getFriendlyName(raw){
  if(!raw)return null;
  if(raw.includes('@'))raw=raw.split('@')[0];
  return accentuateName(raw.split(/[\s._-]/)[0]);
}

// ═══ INTERCEPTA TOKEN ════════════════════════════════
(function(){
  const origFetch=window.fetch;
  window.fetch=function(input,init){
    init=init||{};const h=init.headers||{};
    const auth=h.Authorization||h.authorization||'';
    if(auth){
      const full=auth.startsWith('Bearer ')?auth:'Bearer '+auth;
      if(full!==_tok){
        _tok=full;_tokTs=Date.now();window.__MGT__=_tok;window.__MGTS__=_tokTs;
        _tokenSessaoExpirou=false;_tokenUltimoErro=0;
        const u=extractUserFromToken(full);
        if(u){_userName=getFriendlyName(u);updateWelcome();}
        uiToken();
      }
    }
    return origFetch.apply(this,arguments);
  };
  const origSet=XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader=function(k,v){
    if(k.toLowerCase()==='authorization'&&v){
      const full=v.startsWith('Bearer ')?v:'Bearer '+v;
      if(full!==_tok){
        _tok=full;_tokTs=Date.now();window.__MGT__=_tok;window.__MGTS__=_tokTs;
        _tokenSessaoExpirou=false;_tokenUltimoErro=0;
        const u=extractUserFromToken(full);
        if(u){_userName=getFriendlyName(u);updateWelcome();}
        uiToken();
      }
    }
    return origSet.apply(this,arguments);
  };
})();

function syncTok(){
  const t=window.__MGT__;
  if(t&&t!==_tok){
    _tok=t;_tokTs=window.__MGTS__||Date.now();
    if(_tokenSessaoExpirou){_tokenSessaoExpirou=false;_tokenUltimoErro=0;log('Sessão restaurada ✓','ok');}
    const u=extractUserFromToken(t);
    if(u){_userName=getFriendlyName(u);updateWelcome();}
    uiToken();
  }
}
window.addEventListener('__mgt__',e=>{
  _tok=e.detail;_tokTs=Date.now();_tokenSessaoExpirou=false;_tokenUltimoErro=0;
  const u=extractUserFromToken(e.detail);
  if(u){_userName=getFriendlyName(u);updateWelcome();}
  uiToken();
});
setInterval(syncTok,800);
function getTok(){return _tok;}
function tokSecs(){
  try{const p=(_tok||'').replace('Bearer ','').split('.');if(p.length!==3)return null;
  const pl=JSON.parse(atob(p[1]));return pl.exp?Math.round((pl.exp*1000-Date.now())/1000):null;}
  catch{return null;}
}

function updateWelcome(){
  const el=document.getElementById('caba-welcome-name');
  if(el&&_userName) el.textContent=_userName;
  const av=document.getElementById('caba-welcome-av');
  if(av&&_userName) av.textContent=_userName[0].toUpperCase();
  // Atualiza role
  const role=document.getElementById('caba-welcome-sub');
  if(role){
    if(isAdmin()) role.textContent='Admin · CD'+getEffectiveBranch()+(CFG.SIMULAR_CD?' (simulando)':'');
    else role.textContent='CD'+getEffectiveBranch()+' · Operador'+(CFG.SIMULAR_CD?' (simulando)':'');
  }
  // Toast
  const toast=document.getElementById('caba-welcome-toast');
  if(toast&&!toast.dataset.shown&&_userName){
    toast.dataset.shown='1';
    const tn=document.getElementById('caba-toast-name');
    if(tn)tn.textContent=_userName;
    toast.classList.add('show');
    setTimeout(()=>toast.classList.add('hide'),3200);
    setTimeout(()=>toast.remove(),3800);
  }
}

// ═══ TOKEN — RENOVAÇÃO SILENCIOSA ════════════════════
async function _renovarTokenSilencioso(){
  if(_tokenRenovando)return false;
  if(_tokenSessaoExpirou&&Date.now()-_tokenUltimoErro<5*60*1000)return false;
  _tokenRenovando=true;
  try{
    const code=await new Promise((resolve,reject)=>{
      const state=Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
      const iframe=document.createElement('iframe');
      iframe.style.cssText='display:none;position:fixed;top:-9999px;';
      document.body.appendChild(iframe);
      const timeout=setTimeout(()=>{try{document.body.removeChild(iframe);}catch(_){}reject(new Error('Timeout'));},20000);
      const monitor=setInterval(()=>{
        try{
          const url=iframe.contentWindow.location.href;
          if(url.includes('baap-sso-login')||url.includes('/login')){
            clearInterval(monitor);clearTimeout(timeout);
            try{document.body.removeChild(iframe);}catch(_){}
            reject(new Error('SESSAO_EXPIROU'));return;
          }
          const c=url.match(/code=([a-f0-9-]+)/)?.[1];
          if(c){clearInterval(monitor);clearTimeout(timeout);try{document.body.removeChild(iframe);}catch(_){}resolve(c);}
        }catch(_){}
      },50);
      iframe.src=`https://baap-sso-api.magazineluiza.com.br/auth?application_id=61df0c4efa2156a81962dd3c&url_callback=https://gestaoativos.magazineluiza.com.br&state=${state}`;
    });
    const res=await fetch(`https://baap-sso-api.magazineluiza.com.br/token/${code}`,{credentials:'include',headers:{'accept':'application/json, text/plain, */*'}});
    const data=await res.json();
    if(data?.value?.access_token){
      _tok='Bearer '+data.value.access_token;
      _tokTs=Date.now();window.__MGT__=_tok;window.__MGTS__=_tokTs;
      _tokenSessaoExpirou=false;_tokenUltimoErro=0;uiToken();
      log('Token renovado ✓','ok');return true;
    }
  }catch(e){
    if(e.message==='SESSAO_EXPIROU'){
      if(!_tokenSessaoExpirou)log('Sessão expirou — clique em qualquer menu do portal','warn');
      _tokenSessaoExpirou=true;_tokenUltimoErro=Date.now();
    }else{
      _tokenRenovando=false;
      const retry=await _renovarTokenSilencioso();
      if(!retry)_tokenUltimoErro=Date.now();
      return retry;
    }
  }finally{_tokenRenovando=false;}
  return false;
}
async function ensureToken(){const s=tokSecs();if(_tok&&s!==null&&s<120)await _renovarTokenSilencioso();}
setInterval(async()=>{const s=tokSecs();if(_tok&&s!==null&&s<=60)await _renovarTokenSilencioso();},15000);

// ═══ HELPERS ═════════════════════════════════════════
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pad=(c,n=4)=>String(c).padStart(n,'0');
const norm=c=>(c||'').toString().replace(/\D/g,'').replace(/^0+/,'');

function getEffectiveBranch(){ return CFG.SIMULAR_CD || _userBranch; }
function isAdmin(){ return getEffectiveBranch()===CFG.ADMIN_BRANCH; }
function isCD(){ return getEffectiveBranch() && getEffectiveBranch()!==CFG.ADMIN_BRANCH; }

function fmtDate(d){
  if(!d)return '—';
  try{
    const dt=new Date(d);
    if(isNaN(dt))return String(d);
    return dt.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  }catch{return String(d);}
}

// SVG icons (16x16 inline, clean)
const ICO={
  warehouse:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l9-5 9 5v13"/><path d="M9 21V12h6v9"/></svg>',
  package:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.89 1.45l8 4A2 2 0 0 1 22 7.24v9.53a2 2 0 0 1-1.11 1.79l-8 4a2 2 0 0 1-1.79 0l-8-4a2 2 0 0 1-1.1-1.8V7.24a2 2 0 0 1 1.11-1.79l8-4a2 2 0 0 1 1.78 0z"/><polyline points="2.32 6.16 12 11 21.68 6.16"/><line x1="12" y1="22.76" x2="12" y2="11"/></svg>',
  mapPin:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  check:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  clock:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  user:'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  truck:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
  inbox:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
};

// ═══ API — Gestão de Ativos ═════════════════════════
async function _refreshOn401(){log('Token 401 - renovando...','warn');await _renovarTokenSilencioso();}
async function req(method,ep,body,retry){
  retry=retry||0;await ensureToken();
  const auth=getTok();if(!auth)throw new Error('Token não capturado.');
  const opts={method,headers:{'Content-Type':'application/json','Authorization':auth}};
  if(body)opts.body=JSON.stringify(body);
  const res=await fetch(CFG.API+ep,opts);
  if(res.status>=200&&res.status<300){const t=await res.text();try{return JSON.parse(t);}catch{return t;}}
  if(res.status===401&&retry<3){await _refreshOn401();return req(method,ep,body,retry+1);}
  const txt=await res.text().catch(()=>'');
  throw new Error('HTTP '+res.status+': '+txt.slice(0,120));
}

const yr=()=>new Date().getFullYear();
const A={
  listarCargas:()=>req('GET',`/v1/expedition/loads?offset=1&limit=100&status=PENDING,CREATED,HAS_NF,NF_ERROR&startDate=${yr()}-01-01&endDate=${yr()}-12-31&originCode=${CFG.ORIGIN}`),
  filsCarga:id=>req('GET',`/v1/expedition/load/${id}/conference/branches`),
  itensBranch:(lid,bid)=>req('GET',`/v1/expedition/load/${lid}/conference/branch/${bid}/items?originId=${CFG.ORIGIN}`),
};

// ═══ API — Google Sheets (Apps Script) ══════════════
async function sheets(acao, dados){
  const payload = JSON.stringify({acao, ...dados});
  const r = await fetch(CFG.SHEETS_URL, {
    method:'POST',
    headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body: payload
  });
  return r.json();
}

// ═══ STATE ═══════════════════════════════════════════
let _cargasABA = [];     // cargas ABA ativas da API
let _sheetsData = [];     // dados do Google Sheets
let _pollTimer = null;
let _selectedCD = null;   // CD selecionado no admin

// ═══ CSS — IDÊNTICO ao content_ui.js ═════════════════
function injectCSS(){
  if(document.getElementById('__caba_css__'))return;
  if(!document.head)return setTimeout(injectCSS,10);
  const s=document.createElement('style');
  s.id='__caba_css__';
  s.textContent=`
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');

:root {
  --mg-bg:       #b8bcc8;
  --mg-panel:    #c8ccd8;
  --mg-s1:       #bfc3cf;
  --mg-s2:       #b2b7c4;
  --mg-s3:       #a6abb9;
  --mg-s4:       #9ba0af;
  --mg-b1:       rgba(0,0,0,0.13);
  --mg-b2:       rgba(0,0,0,0.20);
  --mg-t1:       #0f1120;
  --mg-t2:       #3a4060;
  --mg-t3:       #6b7290;
  --mg-blue:     #0078e6;
  --mg-blue2:    #005bbf;
  --mg-grad:     linear-gradient(90deg,#f5a623 0%,#e8384f 22%,#c026d3 45%,#7c3aed 62%,#0078e6 78%,#00c896 100%);
  --mg-green:    #16a34a;
  --mg-green-lt: rgba(22,163,74,0.15);
  --mg-red:      #dc2626;
  --mg-red-lt:   rgba(220,38,38,0.10);
  --mg-orange:   #d97706;
  --mg-shadow:   0 2px 12px rgba(0,0,0,0.15);
  --mg-shadow-lg:0 12px 48px rgba(0,0,0,0.25),0 2px 8px rgba(0,0,0,0.12);
  --mg-radius:   14px;
  --mg-font:     'Inter',-apple-system,BlinkMacSystemFont,sans-serif;
  --mg-mono:     'JetBrains Mono',monospace;
}

#__caba__ *,#__caba__ *::before,#__caba__ *::after{box-sizing:border-box;}
#__caba__ ::-webkit-scrollbar{width:4px;}
#__caba__ ::-webkit-scrollbar-track{background:transparent;}
#__caba__ ::-webkit-scrollbar-thumb{background:var(--mg-s3);border-radius:10px;}

/* ═══ PANEL ═══ */
#__caba__{
  position:fixed;top:20px;right:20px;
  width:520px;height:auto;
  max-height:calc(100vh - 40px);
  background:var(--mg-panel);
  border:1px solid var(--mg-b1);border-radius:16px;
  font-family:var(--mg-font);color:var(--mg-t1);
  z-index:2147483646;
  display:flex;flex-direction:column;
  box-shadow:var(--mg-shadow-lg);
  overflow:hidden;
  will-change:max-height;
  transition:max-height .34s cubic-bezier(.4,0,.2,1),
             opacity .28s ease,
             transform .28s cubic-bezier(.4,0,.2,1);
}
#__caba__.off{opacity:0;pointer-events:none;transform:scale(0.96) translateY(8px);}
#__caba__::before{
  content:'';position:absolute;top:0;left:0;right:0;height:3px;
  background:var(--mg-grad);z-index:5;
  border-radius:16px 16px 0 0;overflow:hidden;
}
#__caba__.minimized{max-height:64px !important;border-radius:26px !important;}
#__caba__.minimized .caba-body,
#__caba__.minimized .caba-log-section,
#__caba__.minimized .sol-tok-bar,
#__caba__.minimized .sol-welcome-inline{opacity:0;pointer-events:none;}
#__caba__.minimized .sol-header{border-bottom:none !important;border-radius:26px !important;}
#__caba__ .caba-body,
#__caba__ .caba-log-section,
#__caba__ .sol-tok-bar,
#__caba__ .sol-welcome-inline{transition:opacity .18s ease;will-change:opacity;}

/* FAB */
#__caba_tab__{
  position:fixed;bottom:24px;right:24px;width:48px;height:48px;
  background:var(--mg-blue);border:none;border-radius:50%;
  cursor:pointer;z-index:2147483645;display:none;
  align-items:center;justify-content:center;
  box-shadow:0 4px 20px rgba(0,120,230,0.38);
  transition:transform .22s cubic-bezier(.4,0,.2,1),box-shadow .22s;color:#fff;font-size:18px;
}
#__caba_tab__:hover{transform:scale(1.1);box-shadow:0 6px 28px rgba(0,120,230,0.52);}
@keyframes tab-pop{0%{transform:scale(0.5);opacity:0;}55%{transform:scale(1.35);opacity:1;}75%{transform:scale(0.92);}100%{transform:scale(1);}}
#__caba_tab__.popping{animation:tab-pop 1.1s cubic-bezier(.34,1.56,.64,1) forwards;}

/* ═══ SPINNER DOMINO ═══ */
.sol-spinner-wrap{width:32px;height:32px;flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;}
.sol-spinner{position:relative;width:60px;height:60px;display:flex;justify-content:center;align-items:center;border-radius:50%;transform:translateX(-38px) scale(0.55);}
.sol-spinner span{position:absolute;top:50%;left:var(--sol-left);width:35px;height:7px;background:var(--mg-blue);animation:sol-dominos 1s ease infinite;box-shadow:2px 2px 3px 0px rgba(0,0,0,0.3);}
.sol-spinner span:nth-child(1){--sol-left:80px;animation-delay:0.125s;}
.sol-spinner span:nth-child(2){--sol-left:70px;animation-delay:0.3s;}
.sol-spinner span:nth-child(3){left:60px;animation-delay:0.425s;}
.sol-spinner span:nth-child(4){animation-delay:0.54s;left:50px;}
.sol-spinner span:nth-child(5){animation-delay:0.665s;left:40px;}
.sol-spinner span:nth-child(6){animation-delay:0.79s;left:30px;}
.sol-spinner span:nth-child(7){animation-delay:0.915s;left:20px;}
.sol-spinner span:nth-child(8){left:10px;}
@keyframes sol-dominos{50%{opacity:0.7;}75%{transform:rotate(90deg);}80%{opacity:1;}}

/* ═══ HEADER ═══ */
.sol-header{
  display:flex;align-items:center;justify-content:space-between;
  padding:10px 16px;border-bottom:1px solid var(--mg-b1);
  flex-shrink:0;cursor:grab;user-select:none;
  border-radius:16px 16px 0 0;position:relative;
  background:radial-gradient(ellipse at 0% 0%,rgba(0,120,230,0.07) 0%,transparent 60%),
    radial-gradient(ellipse at 100% 100%,rgba(0,200,150,0.05) 0%,transparent 55%),var(--mg-panel);
}
.sol-header:active{cursor:grabbing;}
.sol-header-left{display:flex;align-items:center;gap:10px;flex:1;min-width:0;}
.sol-header-info{display:flex;flex-direction:column;justify-content:center;gap:3px;min-width:0;}
.sol-header-title{font-size:15px;font-weight:700;letter-spacing:-0.2px;color:var(--mg-t1);line-height:1.2;white-space:nowrap;}
.sol-header-sub{font-size:10px;color:var(--mg-t3);font-weight:500;line-height:1;}
.sol-header-btns{display:flex;gap:3px;margin-left:8px;flex-shrink:0;}
.sol-hbtn{background:none;border:none;color:var(--mg-t3);cursor:pointer;width:30px;height:30px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:14px;transition:all .18s;font-weight:600;}
.sol-hbtn:hover{background:var(--mg-s2);color:var(--mg-t1);}
.sol-hbtn.close-btn:hover{background:var(--mg-red-lt);color:var(--mg-red);}
#caba-min{position:relative;}
#caba-min::before,#caba-min::after{content:'';position:absolute;left:50%;top:50%;border-radius:2px;transition:all .18s ease;}
#caba-min[data-state='open']::before{width:10px;height:2px;background:currentColor;transform:translate(-50%,-50%);}
#caba-min[data-state='open']::after{display:none;}
#caba-min[data-state='closed']::before{width:9px;height:9px;background:transparent;border:1.8px solid currentColor;border-radius:2px;transform:translate(-50%,-50%);}
#caba-min[data-state='closed']::after{display:none;}

/* ═══ WELCOME INLINE ═══ */
.sol-welcome-inline{padding:9px 16px;display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--mg-b1);flex-shrink:0;background:var(--mg-s1);}
.sol-welcome-av{width:32px;height:32px;border-radius:50%;background:var(--mg-blue);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:#fff;flex-shrink:0;}
.sol-welcome-txt{font-size:13px;color:var(--mg-t2);font-weight:500;}
.sol-welcome-name{font-weight:700;font-size:13px;color:var(--mg-blue);}
.sol-welcome-sub{font-size:10px;color:var(--mg-t3);margin-top:1px;}

/* ═══ WELCOME TOAST ═══ */
@keyframes toast-enter{0%{opacity:0;transform:translate(-50%,-50%) scale(0.82) translateY(24px);}65%{opacity:1;transform:translate(-50%,-50%) scale(1.04) translateY(-4px);}100%{opacity:1;transform:translate(-50%,-50%) scale(1) translateY(0);}}
@keyframes toast-exit{0%{opacity:1;transform:translate(-50%,-50%) scale(1);}100%{opacity:0;transform:translate(-50%,-50%) scale(0.94) translateY(-20px);}}
.caba-welcome-toast{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%) scale(0.82) translateY(24px);background:var(--mg-panel);border:1px solid var(--mg-b1);border-radius:20px;padding:28px 44px;text-align:center;z-index:2147483647;opacity:0;pointer-events:none;box-shadow:var(--mg-shadow-lg);overflow:hidden;}
.caba-welcome-toast::before{content:'';position:absolute;top:0;left:0;right:0;height:3px;background:var(--mg-grad);}
.caba-welcome-toast.show{animation:toast-enter .55s cubic-bezier(.34,1.56,.64,1) forwards;}
.caba-welcome-toast.hide{animation:toast-exit .4s ease-in forwards;}

/* ═══ TOKEN BAR ═══ */
.sol-tok-bar{display:flex;align-items:center;gap:8px;padding:7px 16px;font-size:11.5px;border-bottom:1px solid var(--mg-b1);flex-shrink:0;background:var(--mg-s1);font-weight:600;transition:color .3s;}
.sol-tok-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0;transition:background .3s,box-shadow .3s;}
.sol-tok-label{flex-shrink:0;white-space:nowrap;font-size:11px;}
.sol-tok-track{flex:1;height:4px;background:var(--mg-s3);border-radius:4px;overflow:hidden;min-width:30px;}
.sol-tok-fill{height:100%;border-radius:4px;width:100%;transition:width 1s linear,background-color .4s;}
.sol-tok-bar.ok .sol-tok-dot{background:var(--mg-green);box-shadow:0 0 0 3px rgba(22,163,74,0.22);}
.sol-tok-bar.ok .sol-tok-fill{background:var(--mg-green);}
.sol-tok-bar.ok{color:var(--mg-t2);}
.sol-tok-bar.w .sol-tok-dot{background:var(--mg-orange);animation:tok-blink 1.2s infinite;}
.sol-tok-bar.w .sol-tok-fill{background:var(--mg-orange);}
.sol-tok-bar.w{color:var(--mg-orange);}
.sol-tok-bar.ex .sol-tok-dot{background:var(--mg-red);animation:tok-blink .7s infinite;}
.sol-tok-bar.ex .sol-tok-fill{background:var(--mg-red);}
.sol-tok-bar.ex{color:var(--mg-red);}
@keyframes tok-blink{0%,100%{opacity:1}50%{opacity:.15}}

/* ═══ BODY ═══ */
.caba-body{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;background:var(--mg-bg);max-height:calc(100vh - 220px);}

/* ═══ CARDS ═══ */
.caba-card{background:var(--mg-panel);border:1px solid var(--mg-b1);border-radius:12px;padding:14px 16px;transition:border-color .2s,box-shadow .2s;box-shadow:0 1px 3px rgba(0,0,0,0.08);}
.caba-card:hover{border-color:var(--mg-b2);box-shadow:0 2px 10px rgba(0,0,0,0.12);}
.caba-card-label{font-size:12px;font-weight:700;color:var(--mg-t3);text-transform:uppercase;letter-spacing:1.5px;margin-bottom:10px;}

/* ═══ SVG ICON INLINE ═══ */
.caba-ico{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;flex-shrink:0;}
.caba-ico.blue{color:var(--mg-blue);}
.caba-ico.green{color:var(--mg-green);}
.caba-ico.orange{color:var(--mg-orange);}
.caba-ico.muted{color:var(--mg-t3);}

/* ═══ CD LIST (admin) ═══ */
.caba-cd-list{display:flex;flex-direction:column;gap:7px;}
.caba-cd-item{
  display:flex;align-items:center;justify-content:space-between;
  padding:13px 16px;border-radius:10px;cursor:pointer;
  background:var(--mg-s1);border:1px solid var(--mg-b1);
  transition:all .18s;
}
.caba-cd-item:hover{border-color:var(--mg-blue);background:rgba(0,120,230,0.06);}
.caba-cd-item.active{border-color:var(--mg-blue);background:rgba(0,120,230,0.1);box-shadow:0 0 0 2px rgba(0,120,230,0.15);}
.caba-cd-name{font-size:14px;font-weight:700;color:var(--mg-t1);display:flex;align-items:center;gap:8px;}
.caba-cd-badge{font-size:11px;font-weight:700;padding:4px 10px;border-radius:12px;min-width:24px;text-align:center;}
.caba-cd-badge.pending{background:var(--mg-orange);color:#fff;}
.caba-cd-badge.ok{background:var(--mg-green);color:#fff;}
.caba-cd-badge.none{background:var(--mg-s3);color:#fff;}

/* ═══ CARGA DETAIL ═══ */
.caba-detail{display:flex;flex-direction:column;gap:10px;}
.caba-back{font-size:12px;color:var(--mg-blue);cursor:pointer;font-weight:600;display:flex;align-items:center;gap:4px;margin-bottom:6px;}
.caba-back:hover{text-decoration:underline;}
.caba-carga-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;}
.caba-carga-id{font-size:15px;font-weight:800;color:var(--mg-t1);display:flex;align-items:center;gap:6px;}
.caba-carga-date{font-size:11px;color:var(--mg-t3);font-weight:500;}
.caba-carga-status-bar{
  padding:8px 12px;border-radius:8px;margin-bottom:8px;
  font-size:12px;font-weight:600;display:flex;align-items:center;gap:8px;
}
.caba-carga-status-bar.recebido{background:rgba(0,120,230,0.08);border:1px solid rgba(0,120,230,0.18);color:var(--mg-blue);}
.caba-carga-status-bar.pendente{background:rgba(217,119,6,0.08);border:1px solid rgba(217,119,6,0.18);color:var(--mg-orange);}
.caba-carga-status-bar .caba-status-detail{font-size:10.5px;color:var(--mg-t3);font-weight:500;margin-left:auto;}
.caba-filial-item{
  background:var(--mg-s1);border:1px solid var(--mg-b1);border-radius:10px;
  padding:12px 14px;display:flex;flex-direction:column;gap:8px;
}
.caba-filial-header{display:flex;align-items:center;justify-content:space-between;}
.caba-filial-num{font-size:13px;font-weight:700;color:var(--mg-t1);display:flex;align-items:center;gap:6px;}
.caba-filial-status{font-size:10px;font-weight:700;padding:3px 10px;border-radius:10px;display:flex;align-items:center;gap:4px;}
.caba-filial-status.pendente{background:rgba(217,119,6,0.15);color:var(--mg-orange);}
.caba-filial-status.recebido{background:rgba(0,120,230,0.12);color:var(--mg-blue);}
.caba-filial-status.enviado{background:var(--mg-green-lt);color:var(--mg-green);}
.caba-filial-user{font-size:10px;color:var(--mg-t3);display:flex;align-items:center;gap:4px;margin-top:2px;font-weight:500;}
.caba-asset-row{font-size:12px;color:var(--mg-t2);line-height:1.7;padding:4px 0;border-bottom:1px solid rgba(0,0,0,0.05);}
.caba-asset-row:last-child{border-bottom:none;}
.caba-asset-name{font-weight:600;color:var(--mg-t1);font-size:12.5px;}
.caba-asset-meta{font-size:10.5px;color:var(--mg-t3);font-family:var(--mg-mono);}

/* ═══ BUTTONS ═══ */
.caba-btn{
  padding:9px 16px;border-radius:8px;border:none;font-family:var(--mg-font);
  font-weight:700;font-size:11px;cursor:pointer;transition:all .18s;width:100%;
}
.caba-btn.primary{background:var(--mg-blue);color:#fff;box-shadow:0 2px 10px rgba(0,120,230,0.22);}
.caba-btn.primary:hover{background:var(--mg-blue2);transform:translateY(-1px);}
.caba-btn.success{background:var(--mg-green);color:#fff;box-shadow:0 2px 10px rgba(22,163,74,0.22);}
.caba-btn.success:hover{background:#15803d;transform:translateY(-1px);}
.caba-btn.small{padding:6px 12px;font-size:10px;width:auto;}
.caba-btn:disabled{opacity:0.5;cursor:not-allowed;transform:none !important;}

/* ═══ EMPTY STATE ═══ */
.caba-empty{text-align:center;padding:20px 10px;color:var(--mg-t3);font-size:12px;font-weight:500;}
.caba-empty-icon{font-size:28px;margin-bottom:6px;}

/* ═══ LOADING PULSE ═══ */
.caba-loading{text-align:center;padding:16px;color:var(--mg-t3);font-size:11px;font-weight:600;}
@keyframes caba-pulse{0%,100%{opacity:0.4}50%{opacity:1}}
.caba-loading span{animation:caba-pulse 1.2s infinite;}

/* ═══ LOG ═══ */
.caba-log-section{border-top:1px solid var(--mg-b1);flex-shrink:0;background:var(--mg-panel);}
.caba-log-header{display:flex;align-items:center;justify-content:space-between;padding:8px 14px 7px;cursor:pointer;user-select:none;}
.caba-log-title{font-size:10px;font-weight:700;color:var(--mg-t3);text-transform:uppercase;letter-spacing:1.5px;display:flex;align-items:center;gap:7px;}
.caba-log-count{background:var(--mg-s2);color:var(--mg-blue);font-size:10px;font-weight:700;padding:1px 7px;border-radius:10px;border:1px solid rgba(0,120,230,0.12);}
.caba-log-clear{background:none;border:none;color:var(--mg-t3);font-size:10.5px;cursor:pointer;padding:2px 8px;border-radius:5px;font-family:var(--mg-font);font-weight:600;transition:all .18s;}
.caba-log-clear:hover{color:var(--mg-red);background:var(--mg-red-lt);}
.caba-log-body{max-height:100px;overflow-y:auto;padding:3px 12px 10px;}
.caba-log-entry{font-size:11px;font-family:var(--mg-mono);padding:2px 0 2px 8px;border-left:2px solid;margin-bottom:2px;line-height:1.5;animation:log-in .2s ease;}
@keyframes log-in{from{opacity:0;transform:translateX(-6px)}to{opacity:1;transform:translateX(0)}}
.caba-log-entry.info{border-color:rgba(0,120,230,.35);color:#2a6fb8;}
.caba-log-entry.ok{border-color:rgba(22,163,74,.35);color:var(--mg-green);}
.caba-log-entry.warn{border-color:rgba(217,119,6,.35);color:var(--mg-orange);}
.caba-log-entry.err{border-color:rgba(220,38,38,.35);color:var(--mg-red);}

/* APPEAR */
@keyframes panel-appear{from{opacity:0;transform:translateY(16px) scale(0.97);}to{opacity:1;transform:translateY(0) scale(1);}}
#__caba__:not(.off){animation:panel-appear .35s cubic-bezier(.34,1.56,.64,1);}
`;
  document.head.appendChild(s);
}

// ═══ LOGO ════════════════════════════════════════════
function magaluBrandBlock(size){
  const isLg=size==='lg';
  const fs=isLg?24:16;
  const textW=Math.round(fs*3.25);
  const svgH=Math.round(fs*1.25);
  const svg=`<svg width="${textW}" height="${svgH}" viewBox="0 0 ${textW} ${svgH}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible;"><text x="0" y="${svgH-2}" font-family="'Nunito','Varela Round','Arial Rounded MT Bold','Arial Black',Arial,sans-serif" font-size="${fs}" font-weight="900" fill="#0f1120" letter-spacing="-0.5">Magalu</text></svg>`;
  return `<div style="display:flex;flex-direction:column;align-items:flex-start;line-height:1;gap:0;">${svg}<div style="height:3px;border-radius:2px;background:var(--mg-grad);width:${textW}px;margin-top:2px;"></div></div>`;
}

// ═══ TOKEN UI ════════════════════════════════════════
function uiToken(){
  const el=document.getElementById('caba-tok');
  const tx=document.getElementById('caba-tok-txt');
  const fill=document.getElementById('caba-tok-fill');
  if(!el||!tx)return;
  if(!getTok()){el.className='sol-tok-bar w';tx.textContent='Aguardando token...';if(fill){fill.style.transition='none';fill.style.width='0%';}return;}
  if(_tokenSessaoExpirou){el.className='sol-tok-bar ex';tx.textContent='Sessão expirou';if(fill){fill.style.transition='none';fill.style.width='0%';}return;}
  const s=tokSecs();
  const maxSec=300;
  const pct=s!==null?Math.min(100,Math.max(0,(s/maxSec)*100)):100;
  if(s!==null&&s<=60){el.className='sol-tok-bar ex';tx.textContent=s<=0?'Renovando...':s+'s restantes';if(fill){fill.style.transition='width 1s linear';fill.style.width=pct+'%';}}
  else if(s!==null&&s<=180){el.className='sol-tok-bar w';tx.textContent=Math.ceil(s/60)+'min restantes';if(fill){fill.style.transition='width 5s linear';fill.style.width=pct+'%';}}
  else{el.className='sol-tok-bar ok';tx.textContent=(s!==null?Math.ceil(s/60):5)+'min · Token ativo';if(fill){fill.style.transition='width 5s linear';fill.style.width=pct+'%';}}
}

// ═══ LOG ═════════════════════════════════════════════
let _lc=0;
function log(msg,type){
  type=type||'info';
  const lb=document.getElementById('caba-lb');if(!lb)return;
  _lc++;const lc=document.getElementById('caba-lc');if(lc)lc.textContent=_lc;
  const t=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const d=document.createElement('div');d.className='caba-log-entry '+type;
  d.textContent=t+'  '+msg;lb.appendChild(d);lb.scrollTop=lb.scrollHeight;
  if(lb.children.length>200)lb.removeChild(lb.children[0]);
}

// ═══ BUSCAR CARGAS ABA DA API ═══════════════════════
async function fetchCargasABA(){
  try{
    const r=await A.listarCargas();
    const all=r?.records||(Array.isArray(r)?r:[]);
    _cargasABA=all.filter(c=>c.freightType==='ABA');
    log('Cargas ABA: '+_cargasABA.length+' encontrada(s)','info');
    return _cargasABA;
  }catch(e){
    log('Erro ao buscar cargas: '+e.message,'err');
    return [];
  }
}

// ═══ BUSCAR DETALHES (branches + itens) ═════════════
async function fetchCargaDetail(cargaId){
  try{
    const branches=await A.filsCarga(cargaId);
    const result={id:cargaId,freightType:branches.freightType,departureDate:branches.departureDate,status:branches.status,cds:[]};
    for(const cd of (branches.stockCd||[])){
      const cdData={number:cd.number,filiais:[]};
      for(const br of (cd.branches||[])){
        let itens=[];
        try{
          const raw=await A.itensBranch(cargaId,br.number);
          for(const grp of (raw||[]))for(const item of (grp.items||[]))
            for(const asset of (item.separatedAssets||[]))
              itens.push({
                desc:item.description||item.itemCode,
                category:grp.category||item.category||'',
                plate:asset.plateNumber||'',
                serial:asset.serialNumber||'',
                assetId:asset.assetId,
                tracking:asset.tracking||''
              });
        }catch(_){}
        cdData.filiais.push({number:br.number,status:br.status,itens});
      }
      result.cds.push(cdData);
    }
    return result;
  }catch(e){
    log('Erro detalhes carga #'+cargaId+': '+e.message,'err');
    return null;
  }
}

// ═══ RENDER — ADMIN VIEW ═════════════════════════════
function renderAdminCDList(){
  const body=document.getElementById('caba-content');
  if(!body)return;
  if(!_cargasABA.length){
    body.innerHTML='<div class="caba-empty"><div class="caba-empty-icon"><span class="caba-ico muted"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg></span></div>Nenhuma carga ABA ativa encontrada.<br><span style="font-size:10px;color:var(--mg-t3)">O painel consulta a cada '+Math.round(CFG.POLL_INTERVAL/1000)+'s</span></div>';
    return;
  }

  // Agrupar por CD
  const cdMap={};
  for(const c of _cargasABA){
    const cds=(c.stockCd||'').split(',').map(s=>s.trim()).filter(Boolean);
    for(const cd of cds){
      if(!cdMap[cd])cdMap[cd]=[];
      cdMap[cd].push(c);
    }
  }
  // Incluir CDs padrão mesmo sem cargas
  for(const cd of CFG.CDS_PADRAO){
    if(!cdMap[cd])cdMap[cd]=[];
  }

  let html='<div class="caba-card"><div class="caba-card-label">CDs Intermediários</div><div class="caba-cd-list">';
  const sorted=Object.keys(cdMap).sort((a,b)=>Number(a)-Number(b));
  for(const cd of sorted){
    const cargas=cdMap[cd];
    const count=cargas.length;
    const badgeClass=count>0?'pending':'none';
    html+=`<div class="caba-cd-item" data-cd="${cd}">
      <span class="caba-cd-name"><span class="caba-ico blue">${ICO.warehouse}</span> CD${cd}</span>
      <span class="caba-cd-badge ${badgeClass}">${count>0?count+' carga'+(count>1?'s':''):'—'}</span>
    </div>`;
  }
  html+='</div></div>';
  // Archived button
  html+='<button class="caba-btn small" id="caba-show-archived" style="margin-top:6px;background:var(--mg-s2);color:var(--mg-t2);border:1px solid var(--mg-b1);width:100%;text-align:center;display:flex;align-items:center;justify-content:center;gap:6px;">'+ICO.inbox+' Cargas Arquivadas</button>';
  body.innerHTML=html;

  // Clicks
  body.querySelectorAll('.caba-cd-item').forEach(el=>{
    el.onclick=()=>{
      _selectedCD=el.dataset.cd;
      renderAdminCDDetail();
    };
  });

  // Archived button
  document.getElementById('caba-show-archived').onclick=()=>renderArchivedView();
}

// ═══ RENDER — ARCHIVED VIEW ═════════════════════════
async function renderArchivedView(){
  const body=document.getElementById('caba-content');
  if(!body)return;
  body.innerHTML='<div class="caba-loading"><span>Carregando arquivadas...</span></div>';
  let data=[];
  try{
    const r=await sheets('listarArquivadas',{});
    if(r?.ok)data=r.dados||[];
  }catch(e){log('Erro ao carregar arquivadas: '+e.message,'err');}

  if(!data.length){
    body.innerHTML='<div class="caba-back" id="caba-back-arch">← Voltar</div><div class="caba-empty"><div class="caba-empty-icon"><span class="caba-ico muted">'+ICO.inbox+'</span></div>Nenhuma carga arquivada</div>';
    document.getElementById('caba-back-arch').onclick=()=>renderAdminCDList();
    return;
  }

  // Group by cargaId
  const grouped={};
  for(const d of data){
    if(!grouped[d.cargaId])grouped[d.cargaId]=[];
    grouped[d.cargaId].push(d);
  }

  let html='<div class="caba-back" id="caba-back-arch">← Voltar</div><div class="caba-card"><div class="caba-card-label">'+ICO.inbox+' Cargas Arquivadas</div><div class="caba-detail">';
  for(const [cargaId,rows] of Object.entries(grouped)){
    html+=`<div style="margin-bottom:12px;">
      <div class="caba-carga-header">
        <span class="caba-carga-id"><span class="caba-ico green">${ICO.check}</span> Carga #${cargaId} — Concluída</span>
      </div>`;
    for(const r of rows){
      html+=`<div class="caba-filial-item" style="padding:8px 12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:12px;font-weight:600;">CD${r.cd} → Filial ${pad(r.filial)}</span>
          <span class="caba-filial-status enviado"><span class="caba-ico">${ICO.check}</span> Enviado</span>
        </div>
        <div class="caba-filial-user"><span class="caba-ico muted">${ICO.user}</span> ${r.usuarioEnvio||r.usuarioRecebimento||'—'} · ${fmtDate(r.dataEnvio||r.dataRecebimento)}</div>
      </div>`;
    }
    html+='</div>';
  }
  html+='</div></div>';
  body.innerHTML=html;
  document.getElementById('caba-back-arch').onclick=()=>renderAdminCDList();
}

async function renderAdminCDDetail(){
  const body=document.getElementById('caba-content');
  if(!body||!_selectedCD)return;
  body.innerHTML='<div class="caba-loading"><span>Carregando CD'+_selectedCD+'...</span></div>';

  // Buscar cargas desse CD
  const cargas=_cargasABA.filter(c=>(c.stockCd||'').split(',').map(s=>s.trim()).includes(_selectedCD));
  if(!cargas.length){
    body.innerHTML='<div class="caba-back" id="caba-back">← Voltar</div><div class="caba-empty"><div class="caba-empty-icon"><span class="caba-ico muted"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg></span></div>CD'+_selectedCD+' sem cargas ABA</div>';
    document.getElementById('caba-back').onclick=()=>{_selectedCD=null;renderAdminCDList();};
    return;
  }

  // Auto-registrar cargas no Sheets (garante que existem linhas pra confirmação)
  for(const c of cargas){
    try{
      const br=await A.filsCarga(c.id);
      const cds=[];
      for(const cd of (br.stockCd||[])){
        cds.push({cd:cd.number,filiais:(cd.branches||[]).map(b=>b.number)});
      }
      await sheets('registrarCarga',{cargaId:c.id,cds});
    }catch(_){}
  }

  // Buscar status do Sheets
  let sheetsStatus=[];
  try{
    const sr=await sheets('listarStatus',{cd:_selectedCD});
    if(sr?.ok)sheetsStatus=sr.dados||[];
  }catch(e){log('Sheets offline — mostrando só dados da API','warn');}

  let html=`<div class="caba-back" id="caba-back">← Voltar</div><div class="caba-card"><div class="caba-card-label"><span class="caba-ico blue">${ICO.warehouse}</span> CD${_selectedCD} — ${cargas.length} carga(s) ABA</div><div class="caba-detail">`;
  for(const c of cargas){
    const detail=await fetchCargaDetail(c.id);
    if(!detail)continue;
    const cdInfo=detail.cds.find(cd=>String(cd.number)===_selectedCD);
    if(!cdInfo)continue;

    // Confirmações do Sheets pra essa carga+cd
    const confsCarga=sheetsStatus.filter(s=>String(s.cargaId)===String(c.id));
    const recebido=confsCarga.some(s=>s.statusRecebimento==='RECEBIDO');
    const recebidoData=confsCarga.find(s=>s.dataRecebimento)?.dataRecebimento||'';
    const recebidoUser=confsCarga.find(s=>s.usuarioRecebimento)?.usuarioRecebimento||'';

    const dateStr=fmtDate(c.departureDate);

    // Status geral do recebimento
    const recClass=recebido?'recebido':'pendente';
    const recIcon=recebido?ICO.check:ICO.clock;
    const recLabel=recebido?'Recebido no CD'+_selectedCD:'Aguardando recebimento';
    const recDetail=recebido&&recebidoData?fmtDate(recebidoData):'';

    html+=`<div style="margin-bottom:14px;">
      <div class="caba-carga-header">
        <span class="caba-carga-id"><span class="caba-ico blue">${ICO.package}</span> Carga #${c.id}</span>
        <span class="caba-carga-date">Saída: ${dateStr}</span>
      </div>
      <div class="caba-carga-status-bar ${recClass}">
        <span class="caba-ico">${recIcon}</span> ${recLabel}
        <span class="caba-status-detail">${recDetail}</span>
      </div>`;
    if(recebido&&recebidoUser){
      html+=`<div class="caba-filial-user"><span class="caba-ico muted">${ICO.user}</span> Recebido por: ${recebidoUser}</div>`;
    }

    for(const fil of cdInfo.filiais){
      // Status da filial no Sheets
      const filConf=confsCarga.find(s=>String(s.filial)===String(fil.number));
      const filEnviado=filConf?.statusEnvio==='ENVIADO';
      const filEnvData=filConf?.dataEnvio||'';
      const filEnvUser=filConf?.usuarioEnvio||'';

      const statusClass=filEnviado?'enviado':recebido?'recebido':'pendente';
      let statusLabel='';
      if(filEnviado) statusLabel=`<span class="caba-ico">${ICO.check}</span> Enviado · ${fmtDate(filEnvData)}`;
      else if(recebido) statusLabel=`<span class="caba-ico">${ICO.clock}</span> Aguard. envio`;
      else statusLabel=`<span class="caba-ico">${ICO.clock}</span> Pendente`;

      html+=`<div class="caba-filial-item">
        <div class="caba-filial-header">
          <span class="caba-filial-num"><span class="caba-ico muted">${ICO.mapPin}</span> Filial ${pad(fil.number)}</span>
          <span class="caba-filial-status ${statusClass}">${statusLabel}</span>
        </div>`;
      if(filEnviado&&filEnvUser){
        html+=`<div class="caba-filial-user"><span class="caba-ico muted">${ICO.user}</span> Enviado por: ${filEnvUser}</div>`;
      }
      if(fil.itens.length){
        for(const it of fil.itens){
          const idInfo=it.plate?'Patrimônio: '+it.plate:'Ativo: #'+it.assetId;
          const serialInfo=it.serial?' · Serial: '+it.serial:'';
          html+=`<div class="caba-asset-row">
            <div class="caba-asset-name">${it.desc} <span style="font-size:10px;color:var(--mg-t3)">(${it.category})</span></div>
            <div class="caba-asset-meta">${idInfo}${serialInfo}</div>
          </div>`;
        }
      }else{
        html+='<div class="caba-asset-row" style="color:var(--mg-t3)">Sem itens detalhados</div>';
      }
      html+='</div>';
    }
    // Check if all filiais are sent
    const allFiliaisSent=cdInfo.filiais.every(fil=>{
      const fc=confsCarga.find(s=>String(s.filial)===String(fil.number));
      return fc?.statusEnvio==='ENVIADO';
    });
    if(allFiliaisSent&&cdInfo.filiais.length>0){
      html+=`<div class="caba-carga-status-bar" style="background:var(--mg-green-lt);border-color:rgba(22,163,74,0.2);color:var(--mg-green);margin-top:8px;">
        <span class="caba-ico">${ICO.check}</span> Todas as filiais enviadas — carga concluída
        <button class="caba-btn small" style="margin-left:auto;background:var(--mg-s2);color:var(--mg-t2);border:1px solid var(--mg-b1);" data-action="arquivar" data-carga="${c.id}">Arquivar</button>
      </div>`;
    }

    html+='</div>';
  }

  html+='</div></div>';
  body.innerHTML=html;
  document.getElementById('caba-back').onclick=()=>{_selectedCD=null;renderAdminCDList();};

  // Archive button
  body.querySelectorAll('[data-action="arquivar"]').forEach(btn=>{
    btn.onclick=async(e)=>{
      e.stopPropagation();
      btn.disabled=true;btn.textContent='Arquivando...';
      try{
        await sheets('arquivarCarga',{cargaId:btn.dataset.carga});
        log('Carga #'+btn.dataset.carga+' arquivada','ok');
        renderAdminCDDetail();
      }catch(e){
        btn.disabled=false;btn.textContent='Arquivar';
        log('Erro ao arquivar: '+e.message,'err');
      }
    };
  });
}

// ═══ RENDER — CD VIEW ════════════════════════════════
async function renderCDView(){
  const myCD=getEffectiveBranch();
  const body=document.getElementById('caba-content');
  if(!body)return;
  body.innerHTML='<div class="caba-loading"><span>Buscando cargas para CD'+myCD+'...</span></div>';

  // Buscar cargas ABA que passam pelo nosso CD
  const cargas=_cargasABA.filter(c=>(c.stockCd||'').split(',').map(s=>s.trim()).includes(String(myCD)));
  if(!cargas.length){
    body.innerHTML='<div class="caba-empty"><div class="caba-empty-icon"><span class="caba-ico muted"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg></span></div>Nenhuma carga ABA para o CD'+myCD+'<br><span style="font-size:10px;color:var(--mg-t3)">Consultando a cada '+Math.round(CFG.POLL_INTERVAL/1000)+'s</span></div>';
    return;
  }

  // Register cargas in Sheets only once (checks for existing)
  for(const c of cargas){
    try{
      const br=await A.filsCarga(c.id);
      const cds=[];
      for(const cd of (br.stockCd||[]))cds.push({cd:cd.number,filiais:(cd.branches||[]).map(b=>b.number)});
      await sheets('registrarCarga',{cargaId:c.id,cds});
    }catch(_){}
  }

  // Fetch existing confirmations from Sheets
  let sheetsStatus=[];
  try{
    const sr=await sheets('listarStatus',{cd:String(myCD)});
    if(sr?.ok)sheetsStatus=sr.dados||[];
  }catch(_){}

  let html='<div class="caba-card"><div class="caba-card-label"><span class="caba-ico blue">'+ICO.package+'</span> Cargas para CD'+myCD+'</div><div class="caba-detail">';
  for(const c of cargas){
    const detail=await fetchCargaDetail(c.id);
    if(!detail)continue;
    const cdInfo=detail.cds.find(cd=>String(cd.number)===String(myCD));
    if(!cdInfo)continue;

    const confsCarga=sheetsStatus.filter(s=>String(s.cargaId)===String(c.id));
    const jaRecebido=confsCarga.some(s=>s.statusRecebimento==='RECEBIDO');

    const dateStr=fmtDate(c.departureDate);
    html+=`<div style="margin-bottom:14px;">
      <div class="caba-carga-header">
        <span class="caba-carga-id"><span class="caba-ico blue">${ICO.package}</span> Carga #${c.id}</span>
        <span class="caba-carga-date">Saída CD38: ${dateStr}</span>
      </div>`;

    if(jaRecebido){
      html+=`<div class="caba-carga-status-bar recebido"><span class="caba-ico">${ICO.check}</span> Recebimento já confirmado</div>`;
    }else{
      html+=`<button class="caba-btn primary" style="margin-bottom:8px;" data-action="receber" data-carga="${c.id}">CONFIRMAR RECEBIMENTO</button>`;
    }

    for(const fil of cdInfo.filiais){
      const filConf=confsCarga.find(s=>String(s.filial)===String(fil.number));
      const jaEnviado=filConf?.statusEnvio==='ENVIADO';

      html+=`<div class="caba-filial-item">
        <div class="caba-filial-header">
          <span class="caba-filial-num"><span class="caba-ico muted">${ICO.mapPin}</span> Filial ${pad(fil.number)}</span>`;
      if(jaEnviado){
        html+=`<span class="caba-filial-status enviado"><span class="caba-ico">${ICO.check}</span> Enviado</span>`;
      }else{
        html+=`<button class="caba-btn success small" data-action="enviar" data-carga="${c.id}" data-filial="${fil.number}">Confirmar Envio</button>`;
      }
      html+=`</div>`;
      if(fil.itens.length){
        for(const it of fil.itens){
          const idInfo=it.plate?'Patrimônio: '+it.plate:'Ativo: #'+it.assetId;
          const serialInfo=it.serial?' · Serial: '+it.serial:'';
          html+=`<div class="caba-asset-row">
            <div class="caba-asset-name">${it.desc} <span style="font-size:10px;color:var(--mg-t3)">(${it.category})</span></div>
            <div class="caba-asset-meta">${idInfo}${serialInfo}</div>
          </div>`;
        }
      }
      html+='</div>';
    }
    html+='</div>';
  }
  html+='</div></div>';
  body.innerHTML=html;

  // Event listeners pros botões — send fullName + login
  body.querySelectorAll('[data-action="receber"]').forEach(btn=>{
    btn.onclick=async()=>{
      btn.disabled=true;btn.textContent='Registrando...';
      log('Confirmando recebimento carga #'+btn.dataset.carga,'info');
      try{
        const userStr=(_userFullName||'')+' ('+(_userLogin||'')+')';
        await sheets('confirmarRecebimento',{cargaId:btn.dataset.carga,cd:myCD,usuario:userStr});
        btn.textContent='Recebimento confirmado!';btn.className='caba-btn success';
        log('Recebimento confirmado — carga #'+btn.dataset.carga,'ok');
      }catch(e){
        btn.disabled=false;btn.textContent='CONFIRMAR RECEBIMENTO';
        log('Erro: '+e.message,'err');
      }
    };
  });

  body.querySelectorAll('[data-action="enviar"]').forEach(btn=>{
    btn.onclick=async()=>{
      btn.disabled=true;btn.textContent='...';
      log('Confirmando envio filial '+btn.dataset.filial+' carga #'+btn.dataset.carga,'info');
      try{
        const userStr=(_userFullName||'')+' ('+(_userLogin||'')+')';
        await sheets('confirmarEnvioFilial',{cargaId:btn.dataset.carga,cd:myCD,filial:btn.dataset.filial,usuario:userStr});
        btn.textContent='Enviado';btn.className='caba-btn success small';btn.disabled=true;
        log('Envio filial '+btn.dataset.filial+' confirmado','ok');
        // Check if all filiais of this carga are now sent
        const cargaContainer=btn.closest('[style*="margin-bottom"]');
        if(cargaContainer){
          const allBtns=cargaContainer.querySelectorAll('[data-action="enviar"]');
          const allSent=[...allBtns].every(b=>b.disabled);
          const allStatus=cargaContainer.querySelectorAll('.caba-filial-status.enviado');
          if(allSent || allStatus.length===cargaContainer.querySelectorAll('.caba-filial-item').length){
            cargaContainer.innerHTML=`<div class="caba-carga-status-bar" style="background:var(--mg-green-lt);border-color:rgba(22,163,74,0.2);color:var(--mg-green);text-align:center;justify-content:center;padding:16px;">
              <span class="caba-ico">${ICO.check}</span> Todas as filiais foram enviadas! O administrador foi notificado.
            </div>`;
          }
        }
      }catch(e){
        btn.disabled=false;btn.textContent='Confirmar Envio';
        log('Erro: '+e.message,'err');
      }
    };
  });
}

// ═══ PAINEL ══════════════════════════════════════════
function buildPanel(){
  if(document.getElementById('__caba__'))return;
  if(!document.body)return setTimeout(buildPanel,10);

  // Toast
  const toast=document.createElement('div');
  toast.id='caba-welcome-toast';toast.className='caba-welcome-toast';
  toast.innerHTML=
    '<div style="font-size:13px;color:var(--mg-t2);margin-bottom:4px;font-weight:500;">Bem-vindo de volta,</div>'+
    '<div style="font-size:26px;font-weight:800;color:var(--mg-blue);letter-spacing:-0.5px;" id="caba-toast-name">'+(_userName||'...')+'</div>'+
    '<div style="font-size:10px;color:var(--mg-t3);margin-top:8px;letter-spacing:1px;font-weight:600;">Confirma ABA</div>'+
    '<div style="margin:10px auto 0;display:flex;flex-direction:column;align-items:center;gap:3px;">'+magaluBrandBlock('lg')+'</div>';
  document.body.appendChild(toast);
  if(_userName){
    toast.dataset.shown='1';
    document.getElementById('caba-toast-name').textContent=_userName;
    requestAnimationFrame(()=>{
      toast.classList.add('show');
      setTimeout(()=>toast.classList.add('hide'),3200);
      setTimeout(()=>toast.remove(),3800);
    });
  }

  const root=document.createElement('div');
  root.id='__caba__';
  root.innerHTML=
    '<div class="sol-header" id="caba-drag-handle">'+
      '<div class="sol-header-left">'+
        '<div class="sol-spinner-wrap">'+
          '<div class="sol-spinner">'+
            '<span></span><span></span><span></span><span></span>'+
            '<span></span><span></span><span></span><span></span>'+
          '</div>'+
        '</div>'+
        '<div class="sol-header-info">'+
          '<div class="sol-header-title">Confirma ABA</div>'+
          '<div class="sol-header-sub">created by joao.gmarques</div>'+
        '</div>'+
      '</div>'+
      '<div class="sol-header-btns">'+
        '<button class="sol-hbtn" id="caba-switch" title="Alternar Admin/CD50" style="font-size:11px;">🔄</button>'+
        '<button class="sol-hbtn" id="caba-refresh" title="Atualizar">⟳</button>'+
        '<button class="sol-hbtn" id="caba-min" title="Minimizar"></button>'+
        '<button class="sol-hbtn close-btn" id="caba-close" title="Fechar">✕</button>'+
      '</div>'+
    '</div>'+

    '<div class="sol-welcome-inline">'+
      '<div class="sol-welcome-av" id="caba-welcome-av">?</div>'+
      '<div>'+
        '<div class="sol-welcome-txt">Olá, <span class="sol-welcome-name" id="caba-welcome-name">usuário</span></div>'+
        '<div class="sol-welcome-sub" id="caba-welcome-sub">Aguardando token...</div>'+
      '</div>'+
    '</div>'+

    '<div class="sol-tok-bar w" id="caba-tok">'+
      '<div class="sol-tok-dot"></div>'+
      '<span class="sol-tok-label" id="caba-tok-txt">Aguardando token...</span>'+
      '<div class="sol-tok-track"><div class="sol-tok-fill" id="caba-tok-fill" style="width:0%"></div></div>'+
    '</div>'+

    '<div class="caba-body" id="caba-content">'+
      '<div class="caba-loading"><span>Aguardando token para iniciar...</span></div>'+
    '</div>'+

    '<div class="caba-log-section">'+
      '<div class="caba-log-header" id="caba-lh">'+
        '<span class="caba-log-title">Logs <span class="caba-log-count" id="caba-lc">0</span></span>'+
        '<button class="caba-log-clear" id="caba-lclr">limpar</button>'+
      '</div>'+
      '<div class="caba-log-body" id="caba-lb"><div class="caba-log-entry info">Aguardando...</div></div>'+
    '</div>';

  document.body.appendChild(root);

  const tab=document.createElement('button');
  tab.id='__caba_tab__';tab.innerHTML='📦';
  document.body.appendChild(tab);

  // DRAG
  let isDragging=false,dragOffX=0,dragOffY=0;
  const handle=document.getElementById('caba-drag-handle');
  handle.addEventListener('mousedown',e=>{
    if(e.target.closest('.sol-hbtn'))return;
    isDragging=true;
    const r=root.getBoundingClientRect();
    dragOffX=e.clientX-r.left;dragOffY=e.clientY-r.top;
    document.body.style.userSelect='none';
  });
  document.addEventListener('mousemove',e=>{
    if(!isDragging)return;
    let x=e.clientX-dragOffX,y=e.clientY-dragOffY;
    x=Math.max(0,Math.min(x,window.innerWidth-root.offsetWidth));
    y=Math.max(0,Math.min(y,window.innerHeight-60));
    root.style.left=x+'px';root.style.top=y+'px';root.style.right='auto';
  });
  document.addEventListener('mouseup',()=>{if(isDragging){isDragging=false;document.body.style.userSelect='';}});

  // CLOSE
  document.getElementById('caba-close').onclick=e=>{
    e.stopPropagation();root.classList.add('off');
    tab.style.display='flex';tab.classList.remove('popping');
    void tab.offsetWidth;tab.classList.add('popping');
    setTimeout(()=>tab.classList.remove('popping'),1200);
  };
  tab.onclick=()=>{root.classList.remove('off');tab.style.display='none';};

  // MINIMIZE
  const minBtn=document.getElementById('caba-min');
  minBtn.setAttribute('data-state','open');
  let mini=false;
  minBtn.onclick=e=>{
    e.stopPropagation();mini=!mini;
    root.classList.toggle('minimized',mini);
    minBtn.setAttribute('data-state',mini?'closed':'open');
    minBtn.title=mini?'Restaurar':'Minimizar';
  };

  // REFRESH
  document.getElementById('caba-refresh').onclick=e=>{e.stopPropagation();startPolling();};

  // SWITCH ADMIN/CD — alterna entre visão admin e CD50 pra teste
  document.getElementById('caba-switch').onclick=e=>{
    e.stopPropagation();
    if(CFG.SIMULAR_CD){
      CFG.SIMULAR_CD=false;
      log('Modo: Admin (CD'+_userBranch+')','info');
    }else{
      CFG.SIMULAR_CD=50;
      log('Modo: Simulando CD50','info');
    }
    updateWelcome();
    startPolling();
  };

  // LOG toggle
  let logOpen=true;
  document.getElementById('caba-lh').onclick=()=>{logOpen=!logOpen;document.getElementById('caba-lb').style.display=logOpen?'':'none';};
  document.getElementById('caba-lclr').onclick=e=>{e.stopPropagation();document.getElementById('caba-lb').innerHTML='';_lc=0;document.getElementById('caba-lc').textContent='0';};

  if(_userName)updateWelcome();
  uiToken();
  setInterval(uiToken,5000);

  // Espera token pra iniciar polling
  waitForTokenAndStart();
}

async function waitForTokenAndStart(){
  const check=setInterval(()=>{
    if(getTok()){
      clearInterval(check);
      log('Token capturado — iniciando','ok');
      startPolling();
    }
  },1000);
}

async function startPolling(){
  log('Consultando cargas ABA...','info');
  await fetchCargasABA();
  if(isAdmin()){
    renderAdminCDList();
  }else if(isCD()){
    await renderCDView();
  }else{
    const body=document.getElementById('caba-content');
    if(body) body.innerHTML='<div class="caba-empty"><div class="caba-empty-icon">🔒</div>Branch '+getEffectiveBranch()+' não reconhecido.<br>Admin='+CFG.ADMIN_BRANCH+'</div>';
  }
}

// ═══ INIT ════════════════════════════════════════════
injectCSS();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(buildPanel,600));
else setTimeout(buildPanel,600);
syncTok();

})();
