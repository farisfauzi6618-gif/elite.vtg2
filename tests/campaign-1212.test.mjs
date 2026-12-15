import test,{beforeEach,afterEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {migrate} from '../scripts/migration-core.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-campaign-'));
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+path.join(dir,'initial.db'),SITE_ORIGIN:'https://elite.test',CONFIG_SECRET:'a'.repeat(64),AUTH_SECRET:'b'.repeat(64),PAYMENT_BCA_ACCOUNT_NUMBER:'1234567890',PAYMENT_BCA_ACCOUNT_HOLDER:'FIXTURE ONLY',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:path.join(dir,'files')});
delete process.env.VERCEL;delete process.env.TURSO_AUTH_TOKEN;delete process.env.BLOB_READ_WRITE_TOKEN;
await mkdir('.test-runtime',{recursive:true});
const file=path.resolve('.test-runtime/campaign.mjs');
const compiled=await build({stdin:{contents:`
export * from './lib/database';export * from './modules/order/campaign';export * from './modules/order/campaign-server';export * from './modules/order/campaign-admin';
export {previewRewards} from './modules/order/rewards-server';export {persistPurchase} from './modules/order/first-purchase-server';
export {createCheckout,quoteCheckout} from './modules/catalog/checkout';export {POST as orderPost,DELETE as orderDelete} from './app/api/order/route';
export {POST as adminPost,GET as adminGet} from './app/api/admin/campaign/route';export {GET as campaignGet} from './app/api/campaign/route';
export {encrypt,hash} from './modules/order/order-server';export {registerCustomer,currentCustomer} from './modules/catalog/customers';
export {confirmReservePayment,newReservePayment,cancelReserve,reserveSummary} from './modules/order/reserve-server';
`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,external:['@libsql/client','@vercel/blob','@hyzyla/pdfium'],banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
await writeFile(file,compiled.outputFiles[0].contents);const m=await import(pathToFileURL(file));
const originalNow=Date.now,originalFetch=globalThis.fetch;let now,client;
Date.now=()=>now??originalNow();globalThis.fetch=async()=>{throw Error('External network prohibited in campaign fixtures');};
const req=(body,cookie='',url='/api/order')=>new Request('https://elite.test'+url,{method:'POST',headers:{Origin:'https://elite.test','Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
beforeEach(async()=>{
 now=m.CAMPAIGN_START+3600000;process.env.TURSO_DATABASE_URL='file:'+path.join(dir,crypto.randomUUID()+'.db');client=m.getSqlClient();await migrate(client,new URL('../migrations/',import.meta.url));
 await client.execute('UPDATE website_campaigns SET enabled=1');
 await client.execute({sql:'INSERT INTO settings(id,bot_cipher,chat_id,webhook_cipher,webhook_active) VALUES(1,?,?,?,1)',args:[await m.encrypt('FIXTURE_ONLY'),'123456',await m.encrypt('FIXTURE_ONLY'),]});
});
afterEach(()=>client.close());
after(async()=>{Date.now=originalNow;globalThis.fetch=originalFetch;await rm(file,{force:true});assert.equal(path.dirname(dir),os.tmpdir());await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:200})});
async function seed(price=400000,id=crypto.randomUUID(),sale=null){
 const t=new Date(now).toISOString();await client.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,brand,category,color,price,sale_price,condition,defects,photo_key,created_at,updated_at,published_at,status,reviewed) VALUES(?,?,'','Fixture Shirt','Uniqlo','Shirt','Ivory',?,?,'Good','None','fixture-photo',?,?,?,'published',1)",args:[id,id,price,sale,t,t,t]});await client.execute({sql:'INSERT INTO size_groups(id,product_id,fits,qty,length_cm,width_cm) VALUES(?,?,?,10,70,50)',args:['g-'+id,id,'["M"]']});return {productId:id,groupId:'g-'+id,quantity:1};
}
async function member(){const registered=await m.registerCustomer({name:'Fixture Buyer',identity:crypto.randomUUID()+'@example.test',password:'FIXTURE_PASSWORD_123',consent:true},null);const cookie='elite_customer='+registered.token;return {cookie,customer:await m.currentCustomer(cookie)};}
async function selection(lines,mode){const c=await m.createCheckout({lines,...(mode?{mode}:{})});return new URL(c.url,'https://elite.test').searchParams.get('catalog');}
async function preview(token,cookie='',phone='081234567890'){return m.previewRewards(req({},cookie),{context:'checkout',catalogToken:token,phone});}
async function create(token,{cookie='',phone='081234567890',deposit,expected=true,prepare=false}={}){
 const q=await m.quoteCheckout(token),reward=await preview(token,cookie,phone),quoteId=crypto.randomUUID().replaceAll('-','').repeat(2),quantity=q.lines.reduce((n,l)=>n+l.quantity,0);
 const quote={id:quoteId,amount:10000,grams:Math.ceil(quantity/3)*1000,service:'EZ',courier:'jnt',destination:{id:90,label:'Fixture city',postalCode:'12345'},checkedAt:now,expiresAt:now+3600000};await client.execute({sql:'INSERT INTO shipping_quotes VALUES(?,?,?)',args:[quoteId,JSON.stringify(quote),quote.expiresAt]});
 const body={name:'Fixture Buyer',phone,address:'Fixture Street 10 RT 01',postcode:'12345',item:'Fixture Shirt',quantity,itemAmount:1,quoteId,consent:true,catalogToken:token,rewardChoice:'auto',...(deposit!=null?{depositAmount:deposit,expectedReserveDiscount:reward.discount,expectedReserveVoucher:reward.selected?.id??null}:expected&&reward.selected?{expectedOrderReward:{discount:reward.discount,voucherId:reward.selected.id}}:{})};
 if(prepare)return {body,cookie};
 const r=await m.orderPost(req(body,cookie)),o=await r.json();return {response:r,order:o,cookie:[cookie,r.headers.get('set-cookie')?.split(';')[0]].filter(Boolean).join('; '),body};
}
const row=async id=>(await client.execute({sql:'SELECT * FROM orders WHERE id=?',args:[id]})).rows[0];
test('whole-rupiah capped arithmetic, boundaries and canonical phone keys',async()=>{
 const config=await m.campaignConfig();
 for(const [price,expected] of [[200000,24000],[300000,36000],[400000,48000],[500000,50000],[1000000,50000],[1001,120]]){const q=m.campaignOffers([{productId:'p',category:'Shirt',amount:price}],[],true,[],false,config);assert.equal(q.discount,expected);assert.equal(q.net,price-expected);}
 assert.equal(m.normalizedCampaignPhone('+62 812-3456-7890'),'6281234567890');assert.equal(m.normalizedCampaignPhone('081234567890'),'6281234567890');
 const c={enabled:true,startsAt:m.CAMPAIGN_START,endsAt:m.CAMPAIGN_END,revision:1};assert.equal(m.campaignActive(c,c.startsAt-1),false);assert.equal(m.campaignActive(c,c.startsAt),true);assert.equal(m.campaignActive(c,c.endsAt-1),true);assert.equal(m.campaignActive(c,c.endsAt),false);
});
test('server preview, forged client price and saved guest invoice agree; shipping excluded',async()=>{
 const l=await seed(),t=await selection([l]),p=await preview(t);assert.equal(p.discount,48000);const result=await create(t);assert.equal(result.response.status,201,JSON.stringify(result.order));assert.equal(result.order.item_subtotal,400000);assert.equal(result.order.discount_amount,48000);assert.equal(result.order.total,362000);assert.equal(result.order.discount_voucher_id,m.CAMPAIGN_ID);
 const publicConfig=await (await m.campaignGet()).json();assert.equal(publicConfig.id,m.CAMPAIGN_ID);assert.equal(publicConfig.type,'product');assert.equal(publicConfig.discountValue,12);assert.equal(publicConfig.maximumDiscount,50000);assert.equal(publicConfig.budget,undefined);assert.equal(JSON.stringify(publicConfig).includes('cost'),false);
});
test('multi-item cap is once per order; excluded lines never receive campaign benefit',async()=>{
 const a=await seed(300000),b=await seed(400000);let t=await selection([a,b]);assert.equal((await preview(t)).discount,50000);await client.execute({sql:'INSERT INTO website_campaign_exclusions VALUES(?,?)',args:[m.CAMPAIGN_ID,b.productId]});assert.equal((await preview(t)).discount,36000);const o=await create(t);assert.equal(o.response.status,201,JSON.stringify(o.order));assert.equal(o.order.item_amount,664000);
});
test('all-excluded product shows honest ineligibility and no discount',async()=>{
 const a=await seed();await client.execute({sql:'INSERT INTO website_campaign_exclusions VALUES(?,?)',args:[m.CAMPAIGN_ID,a.productId]});const q=await preview(await selection([a]));assert.equal(q.discount,0);assert.match(q.campaign.reason,/tidak mengikuti/);assert.equal(q.campaign.eligible,false);
});
test('sale, campaign and voucher are competing whole-order schemes, never stacked',async()=>{
 const a=await seed(400000,undefined,380000),t=await selection([a]);let q=await preview(t);assert.equal(q.subtotal,400000);assert.equal(q.discount,48000);assert.equal(q.net,352000);let o=await create(t);assert.equal(o.response.status,201);assert.equal(o.order.item_amount,352000);
 const b=await seed(400000,undefined,300000);q=await preview(await selection([b]),'','081234567891');assert.equal(q.net,300000);assert.equal(q.discount,0);
 const {cookie,customer}=await member();await client.execute({sql:"INSERT INTO purchase_vouchers(id,label,owner_user_id,type,fixed_amount,minimum_order,valid_from,valid_until,active) VALUES('big','Bigger voucher',?,'fixed',70000,0,?,NULL,1)",args:[customer.id,now-1]});
 q=await preview(await selection([a]),cookie,'081234567892');assert.equal(q.selected.id,'big');assert.equal(q.subtotal,400000);assert.equal(q.discount,70000);assert.equal(q.net,330000);
});
test('mixed sale and non-sale chooses lowest whole-order total, no per-item cap stacking',async()=>{
 const a=await seed(400000,undefined,300000),b=await seed(200000),q=await preview(await selection([a,b]));assert.equal(q.net,500000);assert.equal(q.discount,0);assert.equal(q.selected,null);
});
test('pending guest invoice holds one-use entitlement across +62/08 formats; cancellation releases it',async()=>{
 const l=await seed(),a=await create(await selection([l]));assert.equal(a.response.status,201);const t=await selection([l]);assert.equal((await preview(t,'','+6281234567890')).discount,0);
 const deleted=await m.orderDelete(new Request('https://elite.test/api/order',{method:'DELETE',headers:{Origin:'https://elite.test',Cookie:a.cookie}}));assert.equal(deleted.status,200);assert.equal((await preview(t)).discount,48000);
});
test('concurrent writes cannot create two campaign-discounted invoices for one phone',async()=>{
 const l=await seed(),a=await selection([l]),b=await selection([l]);const x=await create(a,{prepare:true}),y=await create(b,{prepare:true});const result=await Promise.all([m.orderPost(req(x.body)),m.orderPost(req(y.body))]);const bodies=await Promise.all(result.map(r=>r.json()));assert.equal(bodies.filter(o=>o.discount_voucher_id===m.CAMPAIGN_ID).length,1);assert.equal((await client.execute('SELECT COUNT(DISTINCT order_id) AS n FROM website_campaign_claims')).rows[0].n,1);
});
test('account key also blocks reuse after member changes phone',async()=>{
 const {cookie}=await member(),l=await seed(),a=await create(await selection([l]),{cookie});assert.equal(a.response.status,201);const q=await preview(await selection([l]),cookie,'081234567899');assert.notEqual(q.selected?.id,m.CAMPAIGN_ID);
});
test('confirmed campaign order remains consumed and verified metrics exclude pending',async()=>{
 const l=await seed(),a=await create(await selection([l]));await client.execute({sql:"UPDATE orders SET confirmed_at=?,payment_state='payment_confirmed' WHERE id=?",args:[now,a.order.id]});const b=await create(await selection([l]),{phone:'081234567891'});assert.equal(b.response.status,201);assert.equal((await preview(await selection([l]))).discount,0);const data=await m.campaignAdmin('');assert.equal(data.metrics.invoices,2);assert.equal(data.metrics.verified_orders,1);assert.equal(data.metrics.verified_discount,48000);assert.equal(data.metrics.net_goods_revenue,352000);assert.equal(data.metrics.verified_units,1);
});
test('Reserve DP uses discounted value; settlement after expiry preserves one discount',async()=>{
 const l=await seed(),t=await selection([l],'reserve'),a=await create(t,{deposit:88000});assert.equal(a.response.status,201,JSON.stringify(a.order));assert.equal(a.order.reservation.depositMinimum,88000);assert.equal(a.order.item_amount,352000);assert.equal(a.order.reservation.remaining,362000);
 const payment=a.order.reservation.payments[0];await client.execute({sql:"UPDATE reserve_payments SET state='submitted',proof_key='fixture',submitted_at=? WHERE id=?",args:[now,payment.id]});await client.execute({sql:"UPDATE orders SET proof_key='fixture',status='submitted' WHERE id=?",args:[a.order.id]});await m.confirmReservePayment(payment.id,'fixture-owner');assert.equal((await m.reserveSummary(await row(a.order.id))).remaining,274000);
 now=m.CAMPAIGN_END+1000;let o=await row(a.order.id);const p=await m.newReservePayment(o,274000,'bca_transfer','owner','Fixture verified only');await m.confirmReservePayment(p,'fixture-owner');o=await row(a.order.id);assert.equal(o.item_amount,352000);assert.equal(o.discount_amount,48000);assert.equal(o.reservation_status,'PAID');assert.equal((await m.reserveSummary(o)).remaining,0);
});
test('confirmed DP consumes entitlement even if Reserve is later cancelled',async()=>{
 const l=await seed(),a=await create(await selection([l],'reserve'),{deposit:88000}),p=a.order.reservation.payments[0];await client.execute({sql:"UPDATE reserve_payments SET state='submitted',proof_key='fixture',submitted_at=? WHERE id=?",args:[now,p.id]});await m.confirmReservePayment(p.id,'fixture-owner');await m.cancelReserve(a.order.id,'fixture-owner');assert.equal((await preview(await selection([l]))).discount,0);
});
test('expired/disabled campaign gives no new discount; stored normal invoice keeps its value',async()=>{
 const l=await seed(),a=await create(await selection([l]));now=m.CAMPAIGN_END;assert.equal((await preview(await selection([l]),'','081234567891')).discount,0);const existing=await preview(a.order.catalog_token??a.body.catalogToken,a.cookie);assert.equal(existing.discount,48000);assert.equal(existing.net,352000);
 await client.execute('UPDATE website_campaigns SET enabled=0');assert.equal((await preview(await selection([l]),'','081234567892')).discount,0);const current=await row(a.order.id);assert.equal(current.discount_amount,48000);
});
test('expired unpaid claims retire the old invoice; proof-bearing claims never release',async()=>{
 const l=await seed(),a=await create(await selection([l]));await client.execute({sql:'UPDATE orders SET created_at=? WHERE id=?',args:[now-8*86400000,a.order.id]});const b=await create(await selection([l]));assert.equal(b.response.status,201);assert.equal((await row(a.order.id)).status,'expired');await client.execute({sql:"UPDATE orders SET created_at=?,proof_key='fixture',status='submitted' WHERE id=?",args:[now-8*86400000,b.order.id]});assert.equal((await preview(await selection([l]))).discount,0);
});
test('admin changes require revision and origin/auth; migration is idempotent and disabled by default',async()=>{
 const l=await seed(),c=await m.campaignConfig();await m.saveCampaignSettings({enabled:false,startsAt:c.startsAt,endsAt:c.endsAt,revision:c.revision,excluded:[l.productId]},'fixture-owner');await assert.rejects(m.saveCampaignSettings({enabled:true,startsAt:c.startsAt,endsAt:c.endsAt,revision:c.revision,excluded:[]},'fixture-owner'),/berubah/);
 assert.equal((await m.adminGet(new Request('https://elite.test/api/admin/campaign'))).status,401);const wrong=req({});wrong.headers.set('origin','https://evil.test');assert.equal((await m.adminPost(wrong)).status,403);await migrate(client,new URL('../migrations/',import.meta.url));assert.equal((await m.campaignConfig()).enabled,false);assert.equal((await m.campaignAdmin('no-match')).products.length,0);
});
test('manual agreed-price orders remain outside campaign and original prices/modal remain unchanged',async()=>{
 const l=await seed(),before=(await client.execute({sql:'SELECT price,sale_price FROM products WHERE id=?',args:[l.productId]})).rows[0];await create(await selection([l]));assert.deepEqual((await client.execute({sql:'SELECT price,sale_price FROM products WHERE id=?',args:[l.productId]})).rows[0],before);const q=await m.previewRewards(req({}),{context:'manual',itemAmount:400000});assert.equal(q.discount,0);assert.equal(q.campaign,undefined);
});
