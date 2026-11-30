'use strict';
// MEU PLAY - backend (Node 18+, sem dependências). Banco: arquivo JSON com gravação atômica.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,DBF=process.env.DB_FILE||path.join(__dirname,'data.json');
let db={user:null,pin:null,profiles:[],items:[],fav:{},hist:{}};
try{Object.assign(db,JSON.parse(fs.readFileSync(DBF,'utf8')))}catch(e){}
const save=()=>{fs.writeFileSync(DBF+'.tmp',JSON.stringify(db));fs.renameSync(DBF+'.tmp',DBF)};
const hash=(p,s=crypto.randomBytes(16).toString('hex'))=>s+':'+crypto.scryptSync(String(p),s,32).toString('hex');
const check=(p,h)=>{try{const[s,x]=h.split(':'),a=Buffer.from(hash(p,s).split(':')[1],'hex'),b=Buffer.from(x,'hex');return a.length===b.length&&crypto.timingSafeEqual(a,b)}catch(e){return false}};
const uid=()=>crypto.randomBytes(6).toString('hex'),sess=new Map(),fails=new Map();
const blocked=ip=>{const f=fails.get(ip);return f&&f.n>=8&&Date.now()-f.t<6e5};
const fail=ip=>{const f=fails.get(ip)||{n:0};f.n++;f.t=Date.now();fails.set(ip,f)};
const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store'});r.end(JSON.stringify(o))};
const str=(x,n)=>String(x==null?'':x).trim().slice(0,n||500),url=x=>{x=str(x,2000);return/^https?:\/\//i.test(x)?x:''};
const adult=i=>i.cat==='Adulto 18+',lock=i=>({id:i.id,type:i.type,title:i.title,cat:i.cat,cover:i.cover,locked:true});
function clean(j){
  const t=['channel','movie','series','cartoon'].includes(j.type)?j.type:null;if(!t||!str(j.title))return null;
  const i={id:j.id&&db.items.some(x=>x.id===j.id)?j.id:uid(),type:t,title:str(j.title,120),cat:str(j.cat,40)||'Geral',cover:url(j.cover),synopsis:str(j.synopsis,2000),trailer:url(j.trailer),
    subs:(Array.isArray(j.subs)?j.subs:[]).slice(0,10).map(s=>({label:str(s.label,30),url:url(s.url)})).filter(s=>s.url)};
  if(t==='series'||t==='cartoon')i.seasons=(Array.isArray(j.seasons)?j.seasons:[]).slice(0,60).map(s=>({n:+s.n||1,eps:(Array.isArray(s.eps)?s.eps:[]).slice(0,500).map(e=>({t:str(e.t,120),u:url(e.u)}))}));
  else i.url=url(j.url);
  return i}
const login=r=>{const t=crypto.randomBytes(24).toString('hex');sess.set(t,{unlocked:false});send(r,200,{token:t})};
function api(q,r,p,j){
  const m=q.method,ip=q.socket.remoteAddress,a=p.split('/').filter(Boolean).slice(1);
  if(p==='/api/status')return send(r,200,{setup:!!db.user});
  if(p==='/api/setup'&&m==='POST'){
    if(db.user)return send(r,403,{error:'A conta já foi criada.'});
    if(!str(j.user)||String(j.pass||'').length<6||!/^\d{4,8}$/.test(String(j.pin||'')))return send(r,400,{error:'Informe usuário, senha (mín. 6 caracteres) e PIN numérico de 4 a 8 dígitos.'});
    db.user={name:str(j.user,40),h:hash(j.pass)};db.pin=hash(j.pin);db.profiles=[{id:uid(),name:str(j.user,40),kids:false}];save();return login(r)}
  if(p==='/api/login'&&m==='POST'){
    if(blocked(ip))return send(r,429,{error:'Muitas tentativas. Aguarde alguns minutos.'});
    if(!db.user||j.user!==db.user.name||!check(j.pass,db.user.h)){fail(ip);return send(r,401,{error:'Usuário ou senha inválidos.'})}
    fails.delete(ip);return login(r)}
  const s=sess.get((q.headers.authorization||'').slice(7));if(!s)return send(r,401,{error:'Sessão expirada. Entre novamente.'});
  const adm=()=>s.unlocked||(send(r,403,{error:'Informe o PIN para continuar.'}),false);
  if(p==='/api/data'&&m==='GET')return send(r,200,{items:db.items.map(i=>!s.unlocked&&adult(i)?lock(i):i),profiles:db.profiles,fav:db.fav,hist:db.hist,unlocked:!!s.unlocked});
  if(p==='/api/pin'&&m==='POST'){
    if(blocked(ip))return send(r,429,{error:'Muitas tentativas. Aguarde alguns minutos.'});
    if(!check(j.pin,db.pin)){fail(ip);return send(r,401,{error:'PIN incorreto.'})}
    fails.delete(ip);s.unlocked=true;return send(r,200,{ok:1})}
  if(p==='/api/lock'&&m==='POST'){s.unlocked=false;return send(r,200,{ok:1})}
  if(p==='/api/pin/change'&&m==='POST'){if(!adm())return;if(!/^\d{4,8}$/.test(String(j.pin||'')))return send(r,400,{error:'PIN deve ter de 4 a 8 dígitos.'});db.pin=hash(j.pin);save();return send(r,200,{ok:1})}
  if(a[0]==='items'){if(!adm())return;
    if(m==='POST'){const i=clean(j);if(!i)return send(r,400,{error:'Tipo e título são obrigatórios.'});const k=db.items.findIndex(x=>x.id===i.id);k<0?db.items.push(i):db.items[k]=i;save();return send(r,200,i)}
    if(m==='DELETE'){db.items=db.items.filter(x=>x.id!==a[1]);save();return send(r,200,{ok:1})}}
  if(a[0]==='profiles'){if(!adm())return;
    if(m==='POST'){if(!str(j.name))return send(r,400,{error:'Informe o nome.'});const p2={id:uid(),name:str(j.name,30),kids:!!j.kids};db.profiles.push(p2);save();return send(r,200,p2)}
    if(m==='DELETE'){if(db.profiles.length<2)return send(r,400,{error:'Mantenha ao menos um perfil.'});db.profiles=db.profiles.filter(x=>x.id!==a[1]);delete db.fav[a[1]];delete db.hist[a[1]];save();return send(r,200,{ok:1})}}
  if((a[0]==='fav'||a[0]==='hist')&&m==='PUT'){
    if(!db.profiles.some(x=>x.id===a[1]))return send(r,404,{error:'Perfil não encontrado.'});
    if(a[0]==='fav')db.fav[a[1]]=(Array.isArray(j.ids)?j.ids:[]).map(x=>str(x,20)).slice(0,500);
    else db.hist[a[1]]=(Array.isArray(j.list)?j.list:[]).slice(0,50).map(x=>({id:str(x.id,20),at:+x.at||0}));
    save();return send(r,200,{ok:1})}
  send(r,404,{error:'Rota não encontrada.'})}
http.createServer((q,r)=>{
  const u=new URL(q.url,'http://x');
  if(!u.pathname.startsWith('/api/')){
    return fs.readFile(path.join(__dirname,'public','index.html'),(e,d)=>{if(e){r.writeHead(500);return r.end('public/index.html não encontrado')}
      r.writeHead(200,{'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});r.end(d)})}
  let b='';q.on('data',d=>{b+=d;if(b.length>2e6)q.destroy()});
  q.on('end',()=>{let j={};try{j=b?JSON.parse(b):{}}catch(e){return send(r,400,{error:'JSON inválido.'})}
    try{api(q,r,u.pathname,j)}catch(e){console.error(e);if(!r.headersSent)send(r,500,{error:'Erro interno.'})}})
}).listen(PORT,()=>console.log('MEU PLAY em http://localhost:'+PORT));
