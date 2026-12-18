// Локальная проверка серверного слоя на временном Postgres: SUPABASE_DB_URL=postgres://postgres@localhost:<порт>/luma PASSWORD_PEPPER=test node server/e2e.ts
import {route} from './api.ts';
import {hashPassword} from './core.ts';
import pg from 'pg';
const db = new pg.Client({connectionString: process.env.SUPABASE_DB_URL}); await db.connect();
await db.query('truncate users, catalog, events, finance, stock_docs, orders, counters, finance_categories, kits, clients, tasks, notes, catalog_terms, sessions, login_attempts restart identity cascade');
await db.query(`insert into users (id,name,role,active,pass_hash) values ('u-admin','Адм','admin',true,$1),('u-mgr','Мен','manager',true,$2),('u-mgr2','Мен2','manager',true,$3)`,[hashPassword('adminpass1'),hashPassword('mgrpass11'),hashPassword('mgrpass22')]);
await db.query(`insert into catalog (id,kind,category,name,unit,price,stock,cost_price) values
 ('p1','product','Мясо','Говядина','кг',0,10,50000),
 ('d1','dish','Горячее','Стейк','порция',100000,null,null),
 ('t1','equipment','Посуда','Тарелка','шт',1000,5,null)`);
await db.query(`update catalog set tech_card='{"lines":[{"productId":"p1","gross":0.3,"net":0.25}]}'::jsonb where id='d1'`);
let fails=0;
const rpc=async(token:string,method:string,args:any={})=>{const r=await route({method:'POST',path:'/api/rpc',headers:token?{authorization:'Bearer '+token}:{},body:{method,args}});return JSON.parse(r.body);};
const ok=(name:string,cond:boolean,extra?:any)=>{console.log((cond?'OK  ':'FAIL')+' '+name,cond?'':JSON.stringify(extra));if(!cond)fails++;};
let r:any=await rpc('','signIn',{password:'wrong',deviceId:'d'}); ok('bad password',r.error==='Неверный пароль',r);
r=await rpc('','signIn',{password:'adminpass1',deviceId:'d'}); ok('admin login',!!r.result?.token,r); const A=r.result.token;
r=await rpc('','signIn',{password:'mgrpass11',deviceId:'d'}); const M=r.result.token;
r=await rpc('','signIn',{password:'mgrpass22',deviceId:'d'}); const M2=r.result.token;
r=await rpc(A,'getSession'); ok('session',r.result?.role==='admin',r);
r=await rpc('bad','loadSnapshot'); ok('no token rejected',r.error==='Требуется вход',r);
r=await rpc(A,'loadSnapshot'); ok('snapshot admin',r.result.db.catalog.length===3&&r.result.people.length===3,Object.keys(r));
const snapM=await rpc(M,'loadSnapshot'); ok('manager hides products & techCard',snapM.result.db.catalog.length===2&&!snapM.result.db.catalog.find((i:any)=>i.techCard),snapM.result.db.catalog);
r=await rpc(M,'upsert',{collection:'catalog',row:{id:'x',kind:'dish',category:'a',name:'n',unit:'u',price:1,stock:null}}); ok('manager cannot edit catalog',/прав/.test(r.error??''),r);
const ev=(id:string,qty:number,status='confirmed')=>({id,title:'E'+id,clientId:'c',format:'banquet',date:'2026-12-20',endDate:'2026-12-20',startTime:'18:00',endTime:'22:00',venue:'v',guests:10,status,lines:[{itemId:'t1',qty,price:1000}],discount:0,serviceFee:0,prepaid:0,notes:'',responsible:'',kits:[],createdAt:'2026-12-18'});
r=await rpc(M,'upsert',{collection:'events',row:ev('e1',4)}); ok('event saved',!r.error,r);
r=await rpc(M2,'upsert',{collection:'events',row:ev('e2',4)}); ok('stock shortage blocks',/Не хватает/.test(r.error??''),r);
r=await rpc(M2,'upsert',{collection:'events',row:ev('e1',1)}); ok('foreign event blocked',/другой сотрудник/.test(r.error??''),r);
const sM2=await rpc(M2,'loadSnapshot'); ok('own events only + all reservations',sM2.result.db.events.length===0&&sM2.result.reservations.length===1,sM2.result);
r=await rpc(A,'createStockDoc',{row:{id:'s1',kind:'receipt',date:'2026-12-18',lines:[{itemId:'p1',qty:5,unitCost:60000}],counterparty:'X',reason:'',comment:'',method:'cash'}}); ok('receipt',!r.error,r);
let s=await rpc(A,'loadSnapshot'); const p1=s.result.db.catalog.find((i:any)=>i.id==='p1');
ok('stock 15 + wavg cost',p1.stock===15&&Math.abs(p1.costPrice-(10*50000+5*60000)/15)<0.01,p1);
ok('finance expense + doc numbers',s.result.db.finance[0].number==='Р-0001'&&s.result.db.stockDocs[0].number==='ПТ-0001'&&s.result.db.finance[0].amount===300000,[s.result.db.finance,s.result.db.stockDocs]);
r=await rpc(A,'writeoffEventProducts',{eventId:'e1'}); ok('techcard writeoff needs dish in event (expected no tech cards)',/нет технологических/.test(r.error??''),r);
r=await rpc(A,'cancelStockDoc',{id:'s1'}); ok('cancel receipt',!r.error,r);
s=await rpc(A,'loadSnapshot'); ok('stock back to 10 & finance cancelled',s.result.db.catalog.find((i:any)=>i.id==='p1').stock===10&&s.result.db.finance[0].status==='cancelled',s.result.db.finance);
r=await rpc(A,'createOperation',{row:{id:'f1',kind:'income',date:'2026-12-18',amount:5000,categoryId:'cat-event-payment',eventId:'e1',counterparty:'',method:'cash',comment:''}}); ok('income',!r.error,r);
r=await rpc(M,'remove',{collection:'events',id:'e1'}); ok('cannot delete event with payments',/сначала отмените/.test(r.error??''),r);
r=await rpc(A,'cancelOperation',{id:'f1'}); r=await rpc(M,'remove',{collection:'events',id:'e1'}); ok('delete after cancel',!r.error,r);
r=await rpc(M,'upsert',{collection:'events',row:ev('e3',2)});
r=await rpc(M,'applyReturnAct',{eventId:'e3',act:{date:'2026-12-21',lines:[{itemId:'t1',issued:2,returned:1,note:'разбита'}]}}); ok('return act',!r.error,r);
s=await rpc(A,'loadSnapshot'); ok('act: stock 4, doc, event done',s.result.db.catalog.find((i:any)=>i.id==='t1').stock===4&&s.result.db.stockDocs.some((d:any)=>d.id==='act-e3')&&s.result.db.events.find((e:any)=>e.id==='e3').status==='done',s.result.db.stockDocs);
r=await rpc(A,'addCatalogTerm',{type:'category',kind:'dish',name:'Десерты'}); ok('term add',!r.error,r);
r=await rpc(A,'renameCatalogTerm',{type:'category',kind:'dish',from:'Горячее',to:'Горячие блюда'}); ok('term rename',!r.error,r);
r=await rpc(A,'removeCatalogTerm',{type:'category',kind:'dish',name:'Горячие блюда'}); ok('term remove blocked',/Используется/.test(r.error??''),r);
r=await rpc(A,'createUser',{name:'Новый',role:'manager',password:'newpass123'}); ok('create user',!r.error,r);
r=await rpc(A,'createUser',{name:'Дубль',role:'manager',password:'newpass123'}); ok('dup password',/уже используется/.test(r.error??''),r);
r=await rpc(M,'createUser',{name:'x',role:'manager',password:'newpass999'}); ok('manager cannot create user',/администратор/.test(r.error??''),r);
const list=await rpc(A,'listPeople'); const nu=list.result.find((u:any)=>u.name==='Новый');
r=await rpc(A,'setPermissions',{id:nu.id,permissions:['events','bogus']}); ok('permissions',!r.error,r);
r=await rpc(A,'updateUser',{id:nu.id,active:false}); ok('disable user',!r.error,r);
r=await rpc('','signIn',{password:'newpass123',deviceId:'d2'}); ok('disabled cannot login',/отключена/.test(r.error??''),r);
r=await rpc(A,'deleteUser',{id:'u-admin'}); ok('cannot delete self',/Свою/.test(r.error??''),r);
// throttling
for(let i=0;i<9;i++) await rpc('','signIn',{password:'nope'+i,deviceId:'bruteforce'});
r=await rpc('','signIn',{password:'adminpass1',deviceId:'bruteforce'}); ok('throttle',/Слишком много/.test(r.error??''),r);
// image upload skipped (needs Storage); landing
process.env.LANDING_ORDERS_SECRET='sec';
let l=await route({method:'POST',path:'/landing/order',headers:{authorization:'Bearer sec'},body:{occasion:'Свадьба',date:'2026-12-30',guests:50,name:'Иван',phone:'+998901234567',comment:'hi'}}); ok('landing order',l.status===200,l);
l=await route({method:'POST',path:'/landing/order',headers:{authorization:'Bearer no'},body:{}}); ok('landing 401',l.status===401,l);
l=await route({method:'GET',path:'/landing/menu',headers:{},body:undefined}); const menu=JSON.parse(l.body); ok('landing menu',l.status===200&&menu.sections.length>0&&JSON.stringify(menu).includes('Стейк'),l.body.slice(0,300));
ok('menu hides product',!JSON.stringify(menu).includes('Говядина'));
console.log(fails?`FAILS: ${fails}`:'ALL OK'); await db.end(); process.exit(fails?1:0);
