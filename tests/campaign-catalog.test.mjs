import test,{beforeEach,afterEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {migrate} from '../scripts/migration-core.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-campaign-catalog-'));
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+path.join(dir,'initial.db'),SITE_ORIGIN:'https://elite.test',CONFIG_SECRET:'a'.repeat(64),AUTH_SECRET:'b'.repeat(64),STORAGE_DRIVER:'local',PUBLIC_PRODUCT_MEDIA_ENABLED:'0'});
delete process.env.VERCEL;delete process.env.TURSO_AUTH_TOKEN;delete process.env.BLOB_READ_WRITE_TOKEN;
await mkdir('.test-runtime',{recursive:true});const file=path.resolve('.test-runtime/campaign-catalog.mjs');
await build({stdin:{contents:`export {getSqlClient} from './lib/database';export * from './modules/order/campaign';export {campaignCardPrice} from './modules/catalog/campaign-preview';export {publicCampaign} from './modules/order/campaign-server';export {ProductCard} from './components/product-card';export {CampaignBanner} from './components/campaign-banner';export {GET as catalogGet} from './app/api/catalog/route';export {saveCampaignSettings} from './modules/order/campaign-admin';export {clearCatalogSnapshot,versionedCatalogResponse} from './modules/catalog/catalog-read-snapshot';`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',outfile:file,loader:{'.css':'empty'},external:['react','react-dom','@libsql/client','@vercel/blob','@hyzyla/pdfium'],banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
const m=await import(pathToFileURL(file));const originalNow=Date.now,originalFetch=globalThis.fetch;let now,client;
Date.now=()=>now;globalThis.fetch=async()=>{throw Error('External requests prohibited in fixtures');};
beforeEach(async()=>{now=m.CAMPAIGN_START+3600000;process.env.TURSO_DATABASE_URL='file:'+path.join(dir,crypto.randomUUID()+'.db');client=m.getSqlClient();await migrate(client,new URL('../migrations/',import.meta.url));await client.execute('UPDATE website_campaigns SET enabled=1');m.clearCatalogSnapshot()});
afterEach(()=>client.close());after(async()=>{Date.now=originalNow;globalThis.fetch=originalFetch;await rm(file,{force:true});assert.equal(path.dirname(dir),os.tmpdir());await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:200})});
const schedule=(extra={})=>({id:m.CAMPAIGN_ID,name:'ELITE 12.12',type:'product',discountType:'percentage',discountValue:12,maximumDiscount:50000,minimumPurchase:0,eligibility:'all',redeemable:true,bannerType:'text',banner:{headline:'12% OFF',subheadline:'(Max 50.000)',supportingText:'Tanpa minimal pembelian · 1 kali untuk 1 pelanggan',ctaLabel:'',ctaHref:''},enabled:true,active:true,startsAt:m.CAMPAIGN_START,endsAt:m.CAMPAIGN_END,excludedProductIds:[],...extra});
const product=(price=400000,extra={})=>({id:'fixture',name:'Fixture Oxford Shirt',brand:'Uniqlo',category:'Shirts',color:'Ivory',price,status:'published',photoKey:null,groups:[{id:'g',productId:'fixture',fits:['M'],qty:2}],...extra});
const markup=(p,c)=>renderToStaticMarkup(createElement(m.ProductCard,{product:p,campaign:c,now,onNavigate(){}}));
async function seed(price=400000){const id=crypto.randomUUID(),date=new Date(now).toISOString();await client.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,brand,category,color,price,condition,defects,created_at,updated_at,published_at,status,reviewed) VALUES(?,?,'','Fixture Oxford','Uniqlo','Shirts','Ivory',?,'Good','None',?,?,?,'published',1)",args:[id,id,price,date,date,date]});await client.execute({sql:'INSERT INTO size_groups(id,product_id,fits,qty) VALUES(?,?,?,2)',args:['g-'+id,id,'["M"]']});return id;}
const get=etag=>m.catalogGet(new Request('https://elite.test/api/catalog?paged=1&page=1',{headers:etag?{'If-None-Match':etag}:{}}));
test('card estimate agrees with backend campaign for single item and per-transaction cap',()=>{
 for(const [amount,net] of [[200000,176000],[300000,264000],[400000,352000],[500000,450000],[1000000,950000]]){
  const p=product(amount),preview=m.campaignCardPrice(p,schedule(),now),quote=m.campaignOffers([{productId:p.id,category:p.category,amount}],[],true,[],false,{...schedule(),oncePerCustomer:true,services:[]});
  assert.equal(preview.min,net);assert.equal(preview.max,quote.net);assert.equal(preview.regularMin,amount);
 }
});
test('catalog card renders discount before navigation with concise copy and no external calls',()=>{
 const html=markup(product(),schedule());assert.match(html,/ELITE 12\.12/);assert.match(html,/<del/);assert.match(html,/352\.000/);assert.doesNotMatch(html,/per pelanggan|Kelayakan|Estimasi 1 barang/);assert.equal((html.match(/<article /g)||[]).length,1);assert.match(html,/href="\/produk\/fixture"/);
});
test('only this campaign changes card display; disabled, expired or unchecked eligibility is unchanged',()=>{
 const plain=markup(product());assert.equal(markup(product(),schedule({enabled:false})),plain);assert.equal(markup(product(),schedule({excludedProductIds:undefined})),plain);
 assert.equal(m.campaignCardPrice(product(),schedule(),m.CAMPAIGN_START-1),null);assert.equal(m.campaignCardPrice(product(),schedule(),m.CAMPAIGN_END),null);
 assert.equal(m.campaignCardPrice(product(),schedule({excludedProductIds:['fixture']}),now),null);
});
test('draft, SOLD, reserved, empty and scheduled products cannot advertise a campaign price',()=>{
 for(const p of [product(400000,{status:'draft'}),product(400000,{soldAt:new Date(now).toISOString()}),product(400000,{groups:[{id:'g',fits:['M'],qty:0}]}),product(400000,{groups:[{id:'g',fits:['M'],qty:1,reservedQty:1}]}),product(400000,{orderableAt:new Date(now+1000).toISOString()})])assert.equal(m.campaignCardPrice(p,schedule(),now),null);
});
test('sale wins when cheaper; card never applies twelve percent on top of sale',()=>{
 assert.equal(m.campaignCardPrice(product(400000,{salePrice:300000}),schedule(),now),null);
 assert.equal(m.campaignCardPrice(product(400000,{salePrice:380000}),schedule(),now).min,352000);
});
test('different sizes/colors use a price range and each one-item estimate is capped',()=>{
 const p=product(400000,{groups:[{id:'m',fits:['M'],qty:1,price:400000},{id:'l',fits:['L'],qty:1,price:600000}]});const q=m.campaignCardPrice(p,schedule(),now);assert.equal(q.min,352000);assert.equal(q.max,550000);const html=markup(p,schedule());assert.match(html,/352\.000/);assert.match(html,/550\.000/);
});
test('banner contains only the requested minimal campaign copy and hides outside its window',()=>{
 const html=renderToStaticMarkup(createElement(m.CampaignBanner,{campaign:schedule(),asOf:new Date(now).toISOString()}));for(const text of ['12% OFF','(Max 50.000)','Tanpa minimal pembelian','1 kali untuk 1 pelanggan'])assert.ok(html.includes(text));assert.doesNotMatch(html,/WEBSITE EXCLUSIVE|Explore|Otomatis|penawaran|countdown/);assert.equal(renderToStaticMarkup(createElement(m.CampaignBanner,{campaign:schedule({enabled:false})})), '');
});
test('public listing batches only visible exclusion IDs and never returns internal costs or margins',async()=>{
 const visible=await seed(),hidden=await seed();await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[hidden]});await client.execute({sql:'INSERT INTO website_campaign_exclusions VALUES(?,?),(?,?)',args:[m.CAMPAIGN_ID,visible,m.CAMPAIGN_ID,hidden]});const publicData=await m.publicCampaign([visible]);assert.deepEqual(publicData.excludedProductIds,[visible]);assert.equal(JSON.stringify(publicData).includes(hidden),false);
 const response=await get(),data=await response.json();assert.equal(response.status,200);assert.deepEqual(data.campaign.excludedProductIds,[visible]);assert.doesNotMatch(JSON.stringify(data.campaign),/unit_cost|cost_basis|recorded_cost|margin|identity_hash|customer/);
});
test('unchanged listing returns 304 without per-product exclusion queries',async()=>{
 await seed();const first=await get();await first.json();const original=client.execute,queries=[];client.execute=function(statement,...args){queries.push(typeof statement==='string'?statement:statement.sql);return original.call(this,statement,...args)};
 try{const next=await get(first.headers.get('etag'));assert.equal(next.status,304);assert.equal(queries.filter(s=>s.includes('FROM website_campaigns')).length,1);assert.equal(queries.filter(s=>s.includes('FROM website_campaign_exclusions')).length,0);}finally{client.execute=original}
});
test('campaign toggle and product exclusion invalidate catalog ETag even when stock is unchanged',async()=>{
 const id=await seed();let response=await get(),etag=response.headers.get('etag');await response.json();const c=await client.execute('SELECT * FROM website_campaigns');let rev=Number(c.rows[0].revision);
 await m.saveCampaignSettings({enabled:true,startsAt:m.CAMPAIGN_START,endsAt:m.CAMPAIGN_END,revision:rev++,excluded:[id]},'fixture-owner');response=await get(etag);assert.equal(response.status,200);let data=await response.json();assert.deepEqual(data.campaign.excludedProductIds,[id]);assert.notEqual(response.headers.get('etag'),etag);etag=response.headers.get('etag');
 await m.saveCampaignSettings({enabled:false,startsAt:m.CAMPAIGN_START,endsAt:m.CAMPAIGN_END,revision:rev,excluded:[id]},'fixture-owner');response=await get(etag);assert.equal(response.status,200);data=await response.json();assert.equal(data.campaign.enabled,false);
});
test('time-only campaign expiry invalidates the previous listing validator without writes',async()=>{
 await seed();const first=await get();await first.json();now=m.CAMPAIGN_END;const expired=await get(first.headers.get('etag'));assert.equal(expired.status,200);assert.equal((await expired.json()).campaign.active,false);
});
test('a display configuration change during response rendering suppresses stale ETag',async()=>{
 await seed();const response=await m.versionedCatalogResponse(new Request('https://elite.test/api/catalog?paged=1'),()=>({products:[]}),{key:'before',current:async()=>'after'});assert.equal(response.headers.get('etag'),null);
});
