import {bcaHtml,biHtml,now as fxNow,sourceFetcher} from './fixtures/malaysia-fx.mjs';
import test,{beforeEach,after} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';import {build} from 'esbuild';import {migrate} from '../scripts/migration-core.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-malaysia-')),png=new Uint8Array(80);png.set([137,80,78,71,13,10,26,10]);
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+path.join(dir,'fixture.db'),TURSO_AUTH_TOKEN:'',SITE_ORIGIN:'https://elite.test',CONFIG_SECRET:'a'.repeat(64),AUTH_SECRET:'b'.repeat(64),STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:path.join(dir,'files'),PAYMENT_BCA_ACCOUNT_NUMBER:'0000000000',PAYMENT_BCA_ACCOUNT_HOLDER:'SIMULATION ONLY',PAYMENT_QRIS_KEY:'qris/simulation',PAYMENT_QRIS_MIME:'image/png',PAYMENT_QRIS_MERCHANT:'SIMULATION ONLY',PAYMENT_QRIS_SHA256:createHash('sha256').update(png).digest('hex')});delete process.env.VERCEL;delete process.env.BLOB_READ_WRITE_TOKEN;delete process.env.BLOB_STORE_ID;
await mkdir('.test-runtime/tests',{recursive:true});const file=path.resolve('.test-runtime/tests/malaysia-checkout.mjs');
await build({stdin:{contents:`export {requestMalaysiaShipping} from './modules/order/shipping-request';export {requestRewardQuote} from './modules/order/reward-request';export {GET as fxCron} from './app/api/cron/malaysia-rate/route';export {refreshMalaysiaFx} from './modules/order/malaysia-fx-server';export {hashPassword} from './lib/auth/password.mjs';export {loginOwner,ownerCookie} from './lib/auth/owner';export {POST as adminShippingPost} from './app/api/admin/order/shipping/route';export {assertShippingQuoteCurrent} from './modules/order/campaign-server';export {previewRewards} from './modules/order/rewards-server';export {validateOrder} from './modules/order/order-server';export {createReserveOrder} from './modules/order/reserve-server';export {orderShippingGrams} from './modules/order/order-items';export {getSqlClient} from './lib/database';export {hash,encrypt,bucket,publicOrder} from './modules/order/order-server';export * from './modules/order/malaysia-types';export * from './modules/order/malaysia-server';export {loadQuote} from './modules/order/checkout-shipping';export {POST as shippingPost} from './app/api/shipping/route';export {POST as orderPost,PATCH as orderPatch,GET as orderGet} from './app/api/order/route';export {GET as configGet} from './app/api/config/route';export {createCheckout} from './modules/catalog/checkout';export {assertJntBookingQuote} from './modules/order/fulfilment';export {updateManualProgress} from './modules/order/manual-progress';export {shippingCampaignDiscount,campaignOffers} from './modules/order/campaign';export {invoiceText,recipientText} from './modules/order/order-types';export {paymentMethodLabel} from './modules/order/payment-types';export {recipientErrors,readDraft,writeDraft,newRequestKey} from './modules/order/checkout-ux';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',packages:'external',outfile:file,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
const m=await import(pathToFileURL(file)),db=m.getSqlClient();await migrate(db,new URL('../migrations/',import.meta.url));await m.bucket().put('qris/simulation',png,{httpMetadata:{contentType:'image/png'}});
process.env.ADMIN_EMAIL='owner@elite.test';process.env.ADMIN_PASSWORD_HASH=await m.hashPassword('SIMULATED_ADMIN_SETTINGS_ONLY');
const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('No external shipping, payment or Telegram requests allowed in Malaysia fixtures')};
after(async()=>{globalThis.fetch=originalFetch;db.close();assert.ok(path.basename(dir).startsWith('elite-malaysia-'));await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});await rm(file,{force:true})});
const address={line1:'UNIT 12 SIMULATED STREET',line2:'SIMULATED APARTMENT',city:'Petaling Jaya',state:'Selangor',postcode:'46000',country:'MY'};
const request=(url,body,cookie='',method=body===undefined?'GET':'POST',extra={})=>new Request('https://elite.test'+url,{method,headers:{Origin:'https://elite.test','Content-Type':'application/json',Cookie:cookie,...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
const count=async table=>Number((await db.execute('SELECT COUNT(*) n FROM '+table)).rows[0].n);
beforeEach(async()=>{
 for(const table of ['tracking_links','shipment_tracking','shipments','loyalty_stamp_history','loyalty_order_credits','loyalty_rewards','loyalty_cycles','analytics_event_products','analytics_events','analytics_order_context','analytics_checkout_context','analytics_sessions','first_purchase_discounts','purchase_voucher_claims','orders','catalog_sales','catalog_checkouts','stock_history','size_groups','products','customer_sessions','customer_trash','customers','settings','shipping_quotes','shipping_locations','limits'])await db.execute('DELETE FROM '+table);
 await db.execute({sql:"INSERT INTO settings(id,bot_cipher,chat_id,webhook_cipher,webhook_active) VALUES(1,?,'SIMULATION',?,1)",args:[await m.encrypt('SIMULATED_BOT'),await m.encrypt('SIMULATED_WEBHOOK')]});
 await db.execute("UPDATE shipping_protection_config SET enabled=1,mode='jnt_counter' WHERE id=1");const now=new Date().toISOString();await db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,brand,price,status,reviewed,photo_key,created_at,updated_at,published_at) VALUES('p','SIMULATION','','SIMULATION POLO','PRL',175000,'published',1,'SIMULATED_PHOTO',?,?,?)",args:[now,now,now]});await db.execute("INSERT INTO size_groups(id,product_id,fits,qty,length_cm,width_cm) VALUES('g','p','[\"M\"]',5,60,50)");
});
async function enable(rateIdr=4307){const old=await m.malaysiaConfig();return m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr,revision:old.revision})}
async function payload(quantity=1){const selected=await m.createCheckout({lines:[{productId:'p',groupId:'g',quantity}]}),catalogToken=new URL(selected.url,'https://elite.test').searchParams.get('catalog'),quote=await m.malaysiaFlatQuote(m.orderShippingGrams(quantity));return {country:'MY',malaysiaAddress:address,name:'SIMULATED MALAYSIA RECIPIENT',phone:'+60123456789',address:'CLIENT VALUE IS NOT AUTHORITATIVE',postcode:'46000',quantity,items:Array(quantity).fill('SIMULATION POLO'),itemAmount:1,quoteId:quote.id,shippingPayment:'prepaid',consent:true,rewardChoice:'none',paymentMethod:'qris_dana',catalogToken}}
const post=(body,key=m.newRequestKey(),cookie='')=>m.orderPost(request('/api/order',body,cookie,'POST',{'Idempotency-Key':key}));

test('Malaysia starts disabled and missing or invalid FX never enables payment',async()=>{assert.equal((await m.malaysiaConfig()).enabled,false);await assert.rejects(m.malaysiaQuote(address,1000),e=>e.status===409);await assert.rejects(m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr:null,revision:0}),e=>e.status===400);for(const raw of ['broken','{"enabled":true}','{"enabled":true,"feeMyrSen":1800,"rateIdr":0,"revision":0}'])assert.equal(m.readMalaysiaConfig(raw).enabled,false);assert.equal(await count('orders'),0)});

test('integer MYR conversion uses configured rate and rounds sen safely, without an example-rate fallback',()=>{assert.equal(m.myrShippingIdr(1800,4307),77526);assert.equal(m.myrShippingIdr(1801,4307),77569);for(const [sen,rate]of [[1800,0],[1800,NaN],[18.5,4307],[1800,4400.5],[Number.MAX_SAFE_INTEGER,100000]])assert.throws(()=>m.myrShippingIdr(sen,rate));assert.equal(m.myrLabel(1800),'RM18');assert.equal(m.myrLabel(1850),'RM18.50')});

test('Malaysia shipping API bypasses domestic providers and charges once for one or three items',async()=>{await enable();for(const quantity of [1,3]){const r=await m.shippingPost(request('/api/shipping',{action:'rates',country:'MY',quantity}));assert.equal(r.status,200);const {quotes}=await r.json();assert.equal(quotes.length,1);assert.equal(quotes[0].amount,77526);assert.equal(quotes[0].grams,m.orderShippingGrams(quantity));assert.equal(quotes[0].protection,undefined);assert.equal(quotes[0].country,'MY');assert.equal(quotes[0].malaysia.addressMode,'manual');assert.equal(quotes[0].destination.postalCode,'')}assert.equal((await m.shippingPost(request('/api/shipping',{action:'search',country:'MY',query:'Kuala Lumpur'}))).status,400)});

test('Malaysia creates a server-priced, pending QRIS order with complete immutable address and FX snapshot',async()=>{await enable();const body=await payload(3),r=await post(body);assert.equal(r.status,201);const o=await r.json();assert.equal(o.item_amount,525000);assert.equal(o.shipping_amount,77526);assert.equal(o.total,602526);assert.equal(o.payment_method,'qris_dana');assert.equal(o.payment_state,'awaiting_proof');assert.equal(o.shipping_protection_fee,null);assert.deepEqual(o.quote.malaysia.address,address);assert.equal(o.quote.malaysia.rateIdr,4307);assert.equal(o.quote.malaysia.feeMyrSen,1800);assert.equal(o.address,address.line1+'\n'+address.line2);assert.equal(o.quote.destination.label,'Petaling Jaya, Selangor, 46000, Malaysia');assert.equal(m.paymentMethodLabel(o.payment_method,o.quote.country),'Touch n go Via QRIS');assert.equal(Number((await db.execute("SELECT qty FROM size_groups WHERE id='g'")).rows[0].qty),5);assert.match(m.invoiceText(o),/Malaysia/);assert.match(m.invoiceText(o),/RM18/);assert.match(m.invoiceText(o),/Touch n go Via QRIS/);assert.match(m.recipientText(o),/Selangor/)});

test('FX changes reject stale quotes while a created invoice and idempotent retry retain their saved totals',async()=>{await enable();const body=await payload(),key=m.newRequestKey(),first=await post(body,key);assert.equal(first.status,201);const o=await first.json(),cookie=first.headers.get('set-cookie').split(';')[0];await enable(4501);await db.execute('UPDATE shipping_quotes SET expires_at=0');const retry=await post(body,key);assert.equal(retry.status,200);assert.equal((await retry.json()).total,o.total);const resumed=await m.orderGet(request('/api/order',undefined,cookie));assert.equal((await resumed.json()).quote.malaysia.rateIdr,4307);assert.equal(await count('orders'),1);const stale=await payload();await enable(4511);assert.equal((await post(stale)).status,409)});

test('country, unsafe address, payment and collect tampering cannot bypass the Malaysia server quote',async()=>{await enable();const body=await payload();assert.equal((await post({...body,country:'ID'})).status,400);assert.equal((await post({...body,malaysiaAddress:{...address,line1:''}})).status,400);assert.equal((await post({...body,shippingPayment:'collect'})).status,400);assert.equal((await post({...body,paymentMethod:'bca_transfer'})).status,409);assert.equal((await post({...body,country:'SG'})).status,400);assert.equal((await post({...body,total:1})).status,400);assert.equal(await count('orders'),0)});

test('Malaysian phone formatting is preserved while manual address text has no geographic lookup rule',()=>{assert.equal(m.malaysiaPhone('012-345 6789'),'+60123456789');assert.equal(m.malaysiaPhone('60123456789'),'+60123456789');assert.equal(m.recipientErrors({name:'SIMULATION',phone:'+60123456789',address:address.line1,postcode:'46000'},'MY').phone,undefined);assert.ok(m.recipientErrors({name:'SIMULATION',phone:'+60123456789',address:address.line1,postcode:'46000'},'ID').phone);for(const phone of ['+628123456789','+60012345678','123','not phone'])assert.throws(()=>m.malaysiaPhone(phone));for(const value of [{...address,postcode:''},{...address,state:''},{...address,line1:''},{...address,country:'ID'},{...address,city:'X\nY'},{...address,state:'x'.repeat(101)}])assert.throws(()=>m.malaysiaAddress(value))});

test('Malaysia is excluded from domestic shipping discounts and automatic courier booking',async()=>{await enable();const q=await m.malaysiaQuote(address,1000);assert.equal(m.shippingCampaignDiscount({discountType:'percentage',discountValue:100,maximumDiscount:100000,minimumPurchase:0,services:[]},175000,q),0);assert.throws(()=>m.assertJntBookingQuote({quote:q}),e=>e.status===409);const body=await payload(),r=await post(body);const o=await r.json();assert.equal((await m.orderPatch(request('/api/order',{paymentMethod:'bca_transfer'},r.headers.get('set-cookie').split(';')[0],'PATCH'))).status,400);await db.execute({sql:"UPDATE orders SET status='submitted',proof_key='SIMULATED_PROOF' WHERE id=?",args:[o.id]});const confirmed=await m.updateManualProgress(o.id,{action:'confirm',revision:0},'SIMULATED_OWNER');assert.equal(confirmed.status,'PREPARING');assert.equal(Number((await db.execute("SELECT qty FROM size_groups WHERE id='g'")).rows[0].qty),4);const shipped=await m.updateManualProgress(o.id,{action:'ship',revision:1,courier:'SIMULATED INTERNATIONAL COURIER',trackingNumber:'MY123456789'},'SIMULATED_OWNER');assert.equal(shipped.status,'SHIPPED')});

test('Malaysia checkout draft retains country, address and QRIS selection through browser refresh',()=>{const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},draft={country:'MY',malaysiaAddress:address,recipient:{name:'SIMULATION',phone:'+60123456789',address:address.line1,postcode:'46000'},destination:{id:0,label:'Selangor, Malaysia',postalCode:'46000'},shippingPayment:'prepaid',paymentMethod:'qris_dana',requestKey:m.newRequestKey(),expiresAt:Date.now()+10000};m.writeDraft(storage,'test',draft);assert.deepEqual(m.readDraft(storage,'test'),draft)});


test('Malaysia admin settings require owner authentication and same-origin, reject tampering and stale revisions',async()=>{
 const body={action:'save-malaysia',enabled:true,feeMyrSen:1800,rateIdr:4307,revision:0};
 assert.equal((await m.adminShippingPost(request('/api/admin/order/shipping',body))).status,401);
 const login=request('/api/auth/owner',{}),cookie=m.ownerCookie(login,await m.loginOwner(login,{email:'owner@elite.test',password:'SIMULATED_ADMIN_SETTINGS_ONLY'})).split(';')[0];
 assert.equal((await m.adminShippingPost(request('/api/admin/order/shipping',body,cookie,'POST',{Origin:'https://evil.test'}))).status,403);
 assert.equal((await m.adminShippingPost(request('/api/admin/order/shipping',{...body,merchant:'OVERRIDE'},cookie))).status,400);
 const responses=await Promise.all([m.adminShippingPost(request('/api/admin/order/shipping',body,cookie)),m.adminShippingPost(request('/api/admin/order/shipping',body,cookie))]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);assert.equal((await m.malaysiaConfig()).revision,1);
 assert.equal((await m.adminShippingPost(request('/api/admin/order/shipping',body,cookie))).status,409);
});

test('Malaysia Reserve is rejected at shipping and order entry points without inserting a reservation',async()=>{
 await enable();const checkout=await m.createCheckout({mode:'reserve',lines:[{productId:'p',groupId:'g',quantity:1}]}),token=new URL(checkout.url,'https://elite.test').searchParams.get('catalog');
 const rates=await m.shippingPost(request('/api/shipping',{action:'rates',country:'MY',malaysiaAddress:address,quantity:1,catalogToken:token}));assert.equal(rates.status,409);
 const regular=await payload(),response=await post({...regular,catalogToken:token,depositAmount:50000});assert.equal(response.status,409);assert.match((await response.json()).error,/Reserve/);assert.equal(await count('orders'),0);
 await assert.rejects(m.createReserveOrder(null,null,null,{country:'MY'},null,null,null),e=>e.status===409);
});

test('Malaysia cannot create a payment when QRIS is unavailable even while BCA remains configured',async()=>{
 await enable();const body=await payload();const key=process.env.PAYMENT_QRIS_KEY;try{process.env.PAYMENT_QRIS_KEY='';const r=await post(body);assert.equal(r.status,409);assert.equal(await count('orders'),0);const config=await m.configGet(request('/api/config'));assert.equal((await config.json()).malaysia.available,false)}finally{process.env.PAYMENT_QRIS_KEY=key}
});

test('editing a saved Malaysia invoice after FX changes cannot silently replace its locked totals',async()=>{
 await enable();const body=await payload(),first=await post(body),o=await first.json(),cookie=first.headers.get('set-cookie').split(';')[0];await enable(4500);const quote=await m.malaysiaQuote(address,1000);
 const r=await post({...body,quoteId:quote.id},m.newRequestKey(),cookie);assert.equal(r.status,409);assert.match((await r.json()).error,/dikunci/);
 const stored=await m.orderGet(request('/api/order',undefined,cookie)),current=await stored.json();assert.equal(current.total,o.total);assert.equal(current.quote.malaysia.rateIdr,4307);assert.equal(await count('orders'),1);
});


test('Malaysia enforces the 3-item / 1 kg parcel limit on server quotes, linked carts and orders',async()=>{
 await enable();assert.equal((await m.malaysiaQuote(address,1000)).grams,1000);
 for(const grams of [1001,2000,0,-1,NaN,1000.5])await assert.rejects(m.malaysiaQuote(address,grams),e=>e.status===400);
 const cart=await m.createCheckout({lines:[{productId:'p',groupId:'g',quantity:4}]}),catalogToken=new URL(cart.url,'https://elite.test').searchParams.get('catalog');
 const response=await m.shippingPost(request('/api/shipping',{action:'rates',country:'MY',malaysiaAddress:address,quantity:1,catalogToken}));assert.equal(response.status,400);assert.match((await response.json()).error,/3 barang/);
 const q=await m.malaysiaQuote(address,1000),body={...await payload(),catalogToken,quantity:4,items:Array(4).fill('SIMULATION POLO'),quoteId:q.id};const order=await post(body);assert.equal(order.status,400);assert.equal(await count('orders'),0);
 await db.execute({sql:'INSERT INTO shipping_quotes(id,payload,expires_at) VALUES(?,?,?)',args:['a'.repeat(64),JSON.stringify({...q,id:'a'.repeat(64),grams:2000}),q.expiresAt]});await assert.rejects(m.loadQuote('a'.repeat(64),'46000'),e=>e.status===400);
 assert.equal(m.orderShippingGrams(4),2000,'Indonesian weight rules remain unchanged');
});


async function auto(rate=4307){await enable(rate);const c=await m.malaysiaConfig();return m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr:rate,revision:c.revision,autoRate:true})}

test('automatic FX updates only new Malaysia invoices; existing amounts, shipping JSON and idempotent retries stay identical',async()=>{
 await enable();const body=await payload(),key=m.newRequestKey(),first=await post(body,key),order=await first.json(),cookie=first.headers.get('set-cookie').split(';')[0];const before=(await db.execute({sql:'SELECT total,shipping_amount,shipping_json FROM orders WHERE id=?',args:[order.id]})).rows[0];
 await auto();const c=await m.malaysiaConfig(),{fetcher}=sourceFetcher();const update=await m.refreshMalaysiaFx({now:fxNow,fetcher});assert.equal(update.reason,'ok');assert.equal(update.rateIdr,4432);assert.equal((await m.malaysiaConfig()).revision,c.revision+1);
 const after=(await db.execute({sql:'SELECT total,shipping_amount,shipping_json FROM orders WHERE id=?',args:[order.id]})).rows[0];assert.deepEqual(after,before);assert.equal((await (await post(body,key)).json()).total,order.total);assert.equal((await (await m.orderGet(request('/api/order',undefined,cookie))).json()).quote.malaysia.rateIdr,4307);
 const fresh=await post(await payload());assert.equal(fresh.status,201);const next=await fresh.json();assert.equal(next.quote.malaysia.rateIdr,4432);assert.equal(next.shipping_amount,79776);assert.equal(next.total,254776);
 const config=await (await m.configGet(request('/api/config'))).json();assert.equal(config.malaysia.autoRate,undefined);assert.equal(config.malaysia.fx,undefined);
});

test('provider outages, partial data, stale dates and anomalies preserve the last successful rate and pricing revision',async()=>{
 for(const options of [{bca:null,bi:null},{bca:null},{bi:biHtml('4.428,01','1 Desember 2026')},{bca:bcaHtml('6.000,00')}]){
  const old=await auto(4432),before=old.rateUpdatedAt;const result=await m.refreshMalaysiaFx({trigger:'admin',now:fxNow,fetcher:sourceFetcher(options).fetcher});assert.ok(['unavailable','incomplete','stale','anomaly'].includes(result.reason));const after=await m.malaysiaConfig();assert.equal(after.rateIdr,4432);assert.equal(after.rateUpdatedAt,before);assert.equal(after.revision,old.revision);
  await db.execute('UPDATE settings SET malaysia_config=NULL WHERE id=1');
 }
});

test('concurrent and repeated cron invocations claim only one fetch and one daily update',async()=>{
 await auto();let entered,release;const started=new Promise(r=>{entered=r}),gate=new Promise(r=>{release=r});const {fetcher,calls}=sourceFetcher({beforeRead:async()=>{entered();await gate}});const first=m.refreshMalaysiaFx({now:fxNow,fetcher});await started;
 const duplicate=await m.refreshMalaysiaFx({now:fxNow,fetcher});assert.equal(duplicate.reason,'already-checked');release();assert.equal((await first).reason,'ok');assert.equal(calls.length,2);
 assert.equal((await m.refreshMalaysiaFx({now:fxNow+3600000,fetcher})).reason,'already-checked');assert.equal(calls.length,2);
});

test('an owner switching to manual mode during an automatic fetch wins without being overwritten',async()=>{
 await auto();let entered,release;const started=new Promise(r=>{entered=r}),gate=new Promise(r=>{release=r});const {fetcher}=sourceFetcher({beforeRead:async()=>{entered();await gate}});const pending=m.refreshMalaysiaFx({now:fxNow,fetcher});await started;const lease=await m.malaysiaConfig();await m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr:4700,revision:lease.revision,autoRate:false});release();assert.equal((await pending).reason,'conflict');const after=await m.malaysiaConfig();assert.equal(after.autoRate,false);assert.equal(after.rateIdr,4700);
});

test('unchanged verified FX keeps existing unexpired quotes usable and refreshes only source metadata',async()=>{
 await auto(4432);const q=await m.malaysiaQuote(address,1000),before=await m.malaysiaConfig();const result=await m.refreshMalaysiaFx({now:fxNow,fetcher:sourceFetcher().fetcher});assert.equal(result.reason,'ok');assert.equal(result.updated,false);const after=await m.malaysiaConfig();assert.equal(after.revision,before.revision);assert.equal(after.fx.source,'bca_tt_sell');assert.equal((await m.loadQuote(q.id,address.postcode)).amount,79776);
});

test('manual settings and disabled Malaysia do not trigger FX network requests, and fresh attempts are throttled',async()=>{
 await enable();const {fetcher,calls}=sourceFetcher();assert.equal((await m.refreshMalaysiaFx({now:fxNow,fetcher})).reason,'disabled');await auto();await m.refreshMalaysiaFx({trigger:'admin',now:fxNow,fetcher});assert.equal((await m.refreshMalaysiaFx({trigger:'admin',now:fxNow+60000,fetcher})).reason,'already-checked');assert.equal(calls.length,2);
 const c=await m.malaysiaConfig();await m.saveMalaysiaConfig({enabled:false,feeMyrSen:1800,rateIdr:c.rateIdr,autoRate:true,revision:c.revision});assert.equal((await m.refreshMalaysiaFx({now:fxNow+86400000,fetcher})).reason,'disabled');assert.equal(calls.length,2);
});

test('cron requires the existing secret and a production target; valid requests remain bounded and do not create orders',async(t)=>{
 t.mock.timers.enable({apis:['Date'],now:fxNow});
 const previous=globalThis.fetch;const cronRequest=token=>new Request('https://elite.test/api/cron/malaysia-rate',{headers:token?{authorization:'Bearer '+token}:{}});try{
  delete process.env.CRON_SECRET;assert.equal((await m.fxCron(cronRequest('anything'))).status,401);process.env.CRON_SECRET='SIMULATED_FX_CRON_ONLY';assert.equal((await m.fxCron(cronRequest('wrong'))).status,401);
  process.env.VERCEL_ENV='preview';assert.equal((await (await m.fxCron(cronRequest(process.env.CRON_SECRET))).json()).reason,'disabled');
  await auto(4432);process.env.VERCEL_ENV='production';const {fetcher,calls}=sourceFetcher();globalThis.fetch=fetcher;const response=await m.fxCron(cronRequest(process.env.CRON_SECRET));assert.equal(response.status,200);assert.equal((await response.json()).reason,'ok');assert.equal(calls.length,2);assert.equal(await count('orders'),0);assert.equal((await m.fxCron(cronRequest(process.env.CRON_SECRET))).status,200);assert.equal(calls.length,2);
 }finally{globalThis.fetch=previous;delete process.env.VERCEL_ENV;delete process.env.CRON_SECRET}
});

test('automatic settings reject forged metadata and cannot silently replace the current fallback with a client-entered rate',async()=>{
 await auto(4432);const c=await m.malaysiaConfig();await assert.rejects(m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr:1,revision:c.revision,fx:{status:'ok'}}),e=>e.status===400);const saved=await m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr:1,revision:c.revision,autoRate:true});assert.equal(saved.rateIdr,4432);assert.equal(saved.rateUpdatedAt,c.rateUpdatedAt);await assert.rejects(m.saveMalaysiaConfig({enabled:true,feeMyrSen:1800,rateIdr:1,revision:saved.revision}),e=>e.status===409);
});


test('an earlier manual refresh does not suppress the scheduled daily refresh, while duplicate scheduled runs remain deduplicated',async()=>{
 await auto(4432);const {fetcher,calls}=sourceFetcher();assert.equal((await m.refreshMalaysiaFx({trigger:'admin',now:fxNow,fetcher})).reason,'ok');assert.equal((await m.refreshMalaysiaFx({trigger:'cron',now:fxNow+3600000,fetcher})).reason,'ok');assert.equal(calls.length,4);assert.equal((await m.refreshMalaysiaFx({trigger:'cron',now:fxNow+7200000,fetcher})).reason,'already-checked');assert.equal(calls.length,4);
});


test('Malaysia flat quotes do not need an address and record final manual fields only in the invoice',async()=>{
 await enable();
 const response=await m.shippingPost(request('/api/shipping',{action:'rates',country:'MY',quantity:1}));assert.equal(response.status,200);
 const q=(await response.json()).quotes[0];assert.equal(q.amount,77526);assert.equal(q.malaysia.addressMode,'manual');assert.equal(q.malaysia.address.line1,'');
 const manual={...address,line1:'A-1',state:'Wilayah Persekutuan Kuala Lumpur',postcode:'MY 50000',city:'KL'};
 assert.deepEqual(m.malaysiaAddress(manual),manual);
 const body={...await payload(),malaysiaAddress:manual,postcode:manual.postcode,quoteId:q.id};
 const reward=await m.previewRewards(request('/api/rewards/quote',{}),{context:'checkout',catalogToken:body.catalogToken,choice:'none',phone:body.phone,quoteId:q.id,postcode:'',shippingPayment:'prepaid'});assert.equal(reward.net,175000);
 const first=await post(body),o=await first.json();assert.equal(first.status,201,JSON.stringify(o));assert.equal(o.total,252526);assert.equal(o.shipping_amount,77526);assert.deepEqual(o.quote.malaysia.address,manual);assert.equal(o.quote.destination.postalCode,'MY 50000');assert.equal(o.quote.destination.label,'KL, Wilayah Persekutuan Kuala Lumpur, MY 50000, Malaysia');
 const saved=JSON.parse((await db.execute({sql:'SELECT payload FROM shipping_quotes WHERE id=?',args:[q.id]})).rows[0].payload);assert.equal(saved.malaysia.address.line1,'');assert.equal(saved.destination.postalCode,'');
 const tx=await db.transaction('read');try{await m.assertShippingQuoteCurrent(tx,o.quote);await assert.rejects(m.assertShippingQuoteCurrent(tx,{...o.quote,amount:1}),/berubah/)}finally{tx.close()}
 const cookie=first.headers.get('set-cookie').split(';')[0],updated={...manual,line1:'B-2',city:'Petaling Jaya',postcode:'4600'};
 const edit=await post({...body,malaysiaAddress:updated,postcode:updated.postcode},m.newRequestKey(),cookie);assert.equal(edit.status,200);const edited=await edit.json();assert.equal(edited.id,o.id);assert.equal(edited.total,o.total);assert.deepEqual(edited.quote.malaysia.address,updated);assert.equal(await count('orders'),1);
});

test('legacy bound Malaysia quotes and Indonesian postcode rules remain protected',async()=>{
 await enable();const body=await payload(),legacy=await m.malaysiaQuote(address,1000);
 assert.equal((await post({...body,quoteId:legacy.id,malaysiaAddress:{...address,city:'OTHER CITY'}})).status,409);
 assert.equal(await count('orders'),0);
 const value={name:'SIMULATED',phone:'081234567890',address:'SIMULATED STREET ADDRESS',postcode:'MY 50000',quantity:1,items:['SIMULATED'],itemAmount:175000,consent:true};
 assert.throws(()=>m.validateOrder(value,1000,'ID'),/Kode pos/);
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},manual={...address,state:'Wilayah Persekutuan Kuala Lumpur',postcode:'MY 50000'},draft={country:'MY',malaysiaAddress:manual,recipient:{name:'SIMULATION',phone:'+60123456789',address:manual.line1,postcode:manual.postcode},destination:{id:0,label:'Malaysia',postalCode:''},shippingPayment:'prepaid',paymentMethod:'qris_dana',requestKey:m.newRequestKey(),expiresAt:Date.now()+10000};
 m.writeDraft(storage,'manual-my',draft);assert.deepEqual(m.readDraft(storage,'manual-my'),draft);
});


test('Malaysia preview retries, total reads and invoice resume never change any saved invoice column',async()=>{
 await enable();const body=await payload(),key=m.newRequestKey(),response=await post(body,key),order=await response.json(),cookie=response.headers.get('set-cookie').split(';')[0];assert.equal(response.status,201);
 const before=(await db.execute({sql:'SELECT * FROM orders WHERE id=?',args:[order.id]})).rows[0];await enable(4500);
 let calls=0;const shipping=await m.requestMalaysiaShipping({quantity:1},new AbortController().signal,async(_url,init)=>{if(++calls===1)return Response.json({error:'SIMULATED TEMPORARY FAILURE'},{status:503});return m.shippingPost(request('/api/shipping',JSON.parse(init.body),cookie))});assert.equal(calls,2);assert.equal(shipping.quotes[0].malaysia.rateIdr,4500);
 const preview=await m.requestRewardQuote(JSON.stringify({context:'checkout',catalogToken:body.catalogToken,choice:'none',quoteId:shipping.quotes[0].id,postcode:'',shippingPayment:'prepaid'}),new AbortController().signal,1000,async(_url,init)=>Response.json(await m.previewRewards(request('/api/rewards/quote',{},cookie),JSON.parse(init.body))));assert.equal(preview.net,175000);
 const resumed=await m.orderGet(request('/api/order',undefined,cookie));assert.equal(resumed.status,200);const saved=await resumed.json();assert.equal(saved.total,order.total);assert.equal(saved.quote.malaysia.rateIdr,4307);
 assert.deepEqual((await db.execute({sql:'SELECT * FROM orders WHERE id=?',args:[order.id]})).rows[0],before);assert.equal(await count('orders'),1);
});


test('a fresh Malaysia basket uses current FX and a new invoice without updating the old pending invoice',async()=>{
 await enable();const a=await payload(),first=await post(a),old=await first.json(),cookie=first.headers.get('set-cookie').split(';')[0],before=(await db.execute({sql:'SELECT * FROM orders WHERE id=?',args:[old.id]})).rows[0];await enable(4500);const b=await payload(3),key=m.newRequestKey(),second=await post(b,key,cookie);assert.equal(second.status,201,JSON.stringify(await second.clone().json()));const fresh=await second.json();assert.notEqual(fresh.id,old.id);assert.equal(fresh.quote.malaysia.rateIdr,4500);assert.equal(fresh.quantity,3);assert.equal(fresh.payment_method,'qris_dana');assert.equal((await(await post(b,key,cookie)).json()).id,fresh.id);assert.equal(await count('orders'),2);assert.deepEqual((await db.execute({sql:'SELECT * FROM orders WHERE id=?',args:[old.id]})).rows[0],before);const resumed=await(await m.orderGet(request('/api/order',undefined,cookie))).json();assert.equal(resumed.id,old.id);assert.equal(resumed.total,old.total);assert.equal(resumed.quote.malaysia.rateIdr,4307);
});
