// Testes de API: node server.js (outra aba, PORT=3999 DB_FILE=/tmp/t.json) e depois BASE=http://localhost:3999 node test-api.js
const B=(process.env.BASE||'http://localhost:3000')+'/api';let n=0,f=0;
const ok=(c,m)=>{c?n++:f++;console.log((c?'PASS ':'FAIL ')+m)};
const rq=async(m,p,b,t)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:b?JSON.stringify(b):undefined});return{s:r.status,j:await r.json()}};
(async()=>{
 ok((await rq('GET','/status')).j.setup===false,'status inicial sem conta');
 ok((await rq('POST','/setup',{user:'a',pass:'123',pin:'1234'})).s===400,'setup rejeita senha curta');
 let r=await rq('POST','/setup',{user:'admin',pass:'senha123',pin:'1234'});ok(r.s===200&&!!r.j.token,'setup cria conta');
 ok((await rq('POST','/setup',{user:'x',pass:'senha123',pin:'1234'})).s===403,'setup não repete');
 ok((await rq('POST','/login',{user:'admin',pass:'errada'})).s===401,'login errado 401');
 r=await rq('POST','/login',{user:'admin',pass:'senha123'});const t=r.j.token;ok(r.s===200&&!!t,'login correto');
 ok((await rq('GET','/data')).s===401,'dados sem token 401');
 ok((await rq('POST','/items',{type:'channel',title:'X',cat:'Notícias'},t)).s===403,'admin exige PIN');
 ok((await rq('POST','/pin',{pin:'0000'},t)).s===401,'PIN errado 401');
 ok((await rq('POST','/pin',{pin:'1234'},t)).s===200,'PIN correto');
 r=await rq('POST','/items',{type:'channel',title:'Canal Teste',cat:'Notícias',url:'https://exemplo.invalid/a.m3u8'},t);const ch=r.j.id;ok(r.s===200&&!!ch,'cadastra canal');
 r=await rq('POST','/items',{type:'channel',title:'Canal Adulto',cat:'Adulto 18+',url:'https://exemplo.invalid/b.m3u8'},t);const ad=r.j.id;ok(r.s===200,'cadastra canal adulto');
 r=await rq('POST','/items',{type:'series',title:'Série',cat:'Drama',seasons:[{n:1,eps:[{t:'Ep1',u:'https://exemplo.invalid/e1.mp4'}]},{n:2,eps:[{t:'Ep1',u:'javascript:alert(1)'}]}]},t);
 ok(r.s===200&&r.j.seasons.length===2&&r.j.seasons[1].eps[0].u==='','série com temporadas; URL insegura descartada');
 ok((await rq('POST','/items',{type:'filme',title:'X'},t)).s===400,'tipo inválido rejeitado');
 r=await rq('PUT','/fav/'+(await rq('GET','/data',null,t)).j.profiles[0].id,{ids:[ch]},t);ok(r.s===200,'favoritos gravam');
 r=await rq('POST','/profiles',{name:'Crianças',kids:true},t);ok(r.s===200&&r.j.kids===true,'cria perfil infantil');
 await rq('POST','/lock',{},t);r=await rq('GET','/data',null,t);const a=r.j.items.find(i=>i.id===ad);ok(a.locked===true&&a.url===undefined,'adulto trancado não expõe link');
 await rq('POST','/pin',{pin:'1234'},t);r=await rq('GET','/data',null,t);ok(r.j.items.find(i=>i.id===ad).url.includes('b.m3u8'),'adulto libera após PIN');
 ok((await rq('DELETE','/items/'+ch,null,t)).s===200,'exclui item');
 r=await rq('POST','/pin/change',{pin:'12'},t);ok(r.s===400,'PIN curto rejeitado');
 for(let i=0;i<9;i++)await rq('POST','/login',{user:'admin',pass:'x'});ok((await rq('POST','/login',{user:'admin',pass:'senha123'})).s===429,'bloqueio após tentativas');
 console.log(`\n${n} passaram, ${f} falharam`);process.exit(f?1:0)})();
