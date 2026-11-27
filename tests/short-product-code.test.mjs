import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createClient} from '@libsql/client';
import {mkdtemp,mkdir,readdir,copyFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {migrate} from '../scripts/migration-core.mjs';

const migration='release_0031_short_product_codes.sql',dir=await mkdtemp(path.join(tmpdir(),'elite-short-code-')),url='file:'+dir+'/fixture.db';
Object.assign(process.env,{TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:'',SITE_ORIGIN:'https://elite.test',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:dir+'/files',AUTH_SECRET:'a'.repeat(64),CONFIG_SECRET:'b'.repeat(64),TEAM_ACCESS_SECRET:'c'.repeat(64),BLOB_READ_WRITE_TOKEN:'',BLOB_STORE_ID:''});delete process.env.VERCEL;
await mkdir('.test-runtime',{recursive:true});const output=path.resolve('.test-runtime/short-product-code.mjs');
await build({stdin:{contents:"export * from './modules/catalog/product-code';export {readProduct,readProducts} from './modules/catalog/server';export {publicProduct,publicProductDetail,matchesProduct} from './modules/catalog/catalog-types';export {listingPage,listingRequest} from './modules/catalog/catalog-listing-page';export {adminInventoryProducts} from './modules/catalog/admin-inventory';export {createManualDraft,changeStock} from './modules/catalog/catalog-service';export {trashProduct,restoreProduct} from './modules/catalog/product-trash';export {instagramCaption} from './modules/catalog/instagram-caption';export {ProductCode} from './components/product-code';export {getSqlClient} from './lib/database';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',outfile:output,banner:{js:"import{createRequire}from'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
const m=await import(pathToFileURL(output)),db=m.getSqlClient();
await mkdir(dir+'/before');for(const name of await readdir(new URL('../migrations/',import.meta.url)))if(name.endsWith('.sql')&&name!==migration)await copyFile(new URL('../migrations/'+name,import.meta.url),dir+'/before/'+name);
await migrate(db,pathToFileURL(dir+'/before/'));
const ids={first:'11111111-1111-4111-8111-111111111111',sameDate:'22222222-2222-4222-8222-222222222222',draft:'33333333-3333-4333-8333-333333333333',sold:'44444444-4444-4444-8444-444444444444',archived:'55555555-5555-4555-8555-555555555555',trash:'66666666-6666-4666-8666-666666666666'};
async function seed(id,{date='2026-11-27',status='published',qty=1,deleted=null,soldAt=null,group=true}={}){
 await db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,brand,category,color,price,condition,defects,status,deleted_at,sold_at,created_at,updated_at,published_at) VALUES(?,?,'','Fixture Polo','Uniqlo','Polo','Navy',200000,'Very good.','None',?,?,?,?,?,?)",args:[id,id,status,deleted,soldAt,date,date,date]});
 if(group)await db.execute({sql:"INSERT INTO size_groups(id,product_id,label,fits,length_cm,width_cm,qty) VALUES(?,?,'M','[\"M\"]',66,54,?)",args:[id+'-g',id,qty]});return id;
}
// Deliberately insert out of chronological/ID order; every retained status is backfilled.
await seed(ids.sameDate,{date:'2026-01-01'});await seed(ids.trash,{date:'2026-06-01',status:'draft',deleted:'2026-11-20'});await seed(ids.first,{date:'2026-01-01'});await seed(ids.archived,{date:'2026-05-01',qty:0,soldAt:'2026-01-01'});await seed(ids.sold,{date:'2026-04-01',qty:0,soldAt:'2026-11-27'});await seed(ids.draft,{date:'2026-03-01',status:'draft'});
const checkout='fixture-checkout',invoice='EV-LOCAL-FIXTURE',legacy=(await db.execute({sql:'SELECT public_code FROM products WHERE id=?',args:[ids.first]})).rows[0].public_code;
await db.execute({sql:'INSERT INTO catalog_checkouts(id,token_hash,lines_json,amount,expires_at,created_at) VALUES(?,?,?,?,?,?)',args:[checkout,'fixture-token',JSON.stringify([{productId:ids.first,groupId:ids.first+'-g',productCode:legacy,quantity:1}]),200000,9999999999999,1]});
await db.execute({sql:"INSERT INTO orders(id,session_hash,created_at,name,phone,address,postcode,item,total,status,catalog_checkout_id) VALUES(?,'fixture',1,'Fixture','0000000000','Fixture only','00000','Fixture Polo',200000,'payment_confirmed',?)",args:[invoice,checkout]});
const snapshot=async()=>Object.fromEntries(await Promise.all(['products','size_groups','orders','catalog_checkouts','stock_history','photos'].map(async table=>[table,(await db.execute('SELECT * FROM '+table+' ORDER BY rowid')).rows.map(({public_number,...rest})=>rest)])));
const before=await snapshot();await migrate(db,new URL('../migrations/',import.meta.url));
const row=async id=>(await db.execute({sql:'SELECT * FROM products WHERE id=?',args:[id]})).rows[0];
after(async()=>{db.close();await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});await rm(output,{force:true});});

test('all historical statuses backfill deterministically without altering products, stock, photos, dates or order references',async()=>{
 assert.deepEqual(await snapshot(),before);
 for(const [index,id] of Object.values(ids).entries())assert.equal((await row(id)).public_number,index+1);
 const all=(await db.execute('SELECT public_number FROM products')).rows.map(r=>r.public_number);assert.equal(new Set(all).size,6);assert.ok(all.every(n=>n>0));
 assert.equal((await row(ids.first)).public_code,legacy);assert.equal((await m.readProduct(ids.first)).productCode,'E1');assert.equal((await m.readProduct(ids.first)).legacyProductCode,legacy);
 assert.deepEqual((await migrate(db,new URL('../migrations/',import.meta.url))).pending,[]);assert.deepEqual(await snapshot(),before);
});
test('new drafts allocate immediately and repeated real draft creation keeps the same UUID and code',async()=>{
 const draftId=crypto.randomUUID(),first=await m.createManualDraft({draftId}),again=await m.createManualDraft({draftId});
 assert.match(first.product.productCode,/^E[1-9][0-9]*$/);assert.equal(first.product.id,again.product.id);assert.equal(first.product.productCode,again.product.productCode);assert.equal(first.product.legacyProductCode,null);
 const stored=await row(first.product.id);assert.equal(first.product.productCode,'E'+stored.public_number);
});
test('concurrent inserts through separate SQLite clients serialize allocation without duplicate numbers',async()=>{
 const second=createClient({url}),fresh=[crypto.randomUUID(),crypto.randomUUID()];
 try{await Promise.all(fresh.map((id,i)=>(i?second:db).batch([{sql:"INSERT INTO products(id,shortcode,instagram_url,name,status,created_at,updated_at) VALUES(?,?,'','Concurrent','draft','2026-11-27','2026-11-27')",args:[id,id]}],'write')));
  const numbers=await Promise.all(fresh.map(async id=>(await row(id)).public_number));assert.equal(new Set(numbers).size,2);assert.equal(Math.abs(numbers[0]-numbers[1]),1);
 }finally{second.close();}
});
test('editing, real stock depletion, trash and restore keep the short code stable',async()=>{
 const id=await seed(crypto.randomUUID()),start=await m.readProduct(id),code=start.productCode;
 await db.execute({sql:"UPDATE products SET name='Edited',price=250000 WHERE id=?",args:[id]});assert.equal((await m.readProduct(id)).productCode,code);
 await m.changeStock({groupId:id+'-g',revision:0,mode:'delta',delta:-1},'fixture-owner');assert.equal((await m.readProduct(id)).productCode,code);
 const sold=await m.readProduct(id);await m.trashProduct({id,version:sold.version,confirmed:true},'fixture-owner');const deleted=await row(id);assert.equal('E'+deleted.public_number,code);
 await m.restoreProduct({id,version:deleted.version});assert.equal((await m.readProduct(id)).productCode,code);
});
test('physical deletion never reuses a number and manual assignment/reset/replacement are blocked',async()=>{
 const id=await seed(crypto.randomUUID(),{group:false,status:'draft'}),number=(await row(id)).public_number;await db.execute({sql:'DELETE FROM products WHERE id=?',args:[id]});
 const next=await seed(crypto.randomUUID(),{group:false,status:'draft'});assert.equal((await row(next)).public_number,number+1);
 for(const value of [null,number,9999])await assert.rejects(db.execute({sql:'UPDATE products SET public_number=? WHERE id=?',args:[value,next]}),/short code cannot change/);
 await assert.rejects(db.execute("UPDATE product_code_counter SET last_value=0 WHERE id=1"),/advance by one/);
 await assert.rejects(db.execute('DELETE FROM product_code_counter'),/cannot be removed/);
 await assert.rejects(db.execute('INSERT OR REPLACE INTO product_code_counter(id,last_value) VALUES(1,0)'),/already exists/);
 await assert.rejects(db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,status,created_at,updated_at,public_number) VALUES(?,?,'','Manual','draft','2026-11-27','2026-11-27',421)",args:[crypto.randomUUID(),crypto.randomUUID()]}),/allocated by the database/);
});
test('failed product writes roll back the counter; numbering crosses E9999 without padding or reassignment',async()=>{
 const start=(await db.execute('SELECT last_value FROM product_code_counter')).rows[0].last_value;
 await assert.rejects(db.batch([{sql:"INSERT INTO products(id,shortcode,instagram_url,name,status,created_at,updated_at) VALUES('rollback','rollback','','Rollback','draft','2026-11-27','2026-11-27')",args:[]},{sql:'INSERT INTO missing_fixture_table VALUES(1)',args:[]}],'write'));
 assert.equal((await db.execute('SELECT last_value FROM product_code_counter')).rows[0].last_value,start);assert.equal(await row('rollback'),undefined);
 await db.execute('WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<10000) INSERT INTO products(id,shortcode,instagram_url,name,status,created_at,updated_at) SELECT \'boundary-\'||x,\'boundary-\'||x,\'\',\'Boundary\',\'draft\',\'2026-11-27\',\'2026-11-27\' FROM n');
 const found=(await db.execute('SELECT id,public_number FROM products WHERE public_number IN (9999,10000) ORDER BY public_number')).rows;assert.equal(found.length,2);
 for(const r of found)assert.equal((await m.readProduct(r.id)).productCode,'E'+r.public_number);
 assert.equal((await m.readProduct(ids.first)).productCode,'E1');
});
const product={id:'fixture',productCode:'E421',legacyProductCode:'EV-1CCE9CA2',name:'Knit Quarter Zip — Beige',brand:'Polo Ralph Lauren',category:'Polo',color:'Beige',price:365000,condition:'Very good.',defects:'None',status:'published',publishedAt:'2026-11-27',features:['long-sleeve'],groups:[{id:'g',qty:1,fits:['M'],tagSize:'L',lengthCm:66,widthCm:54,price:null,condition:null,defects:null}]};
test('exact short and legacy lookup prioritizes the code over names, keeps normal search and rejects partial numeric matches',()=>{
 for(const q of ['E421','e421',' E421 ','EV-1CCE9CA2','ev-1cce9ca2','EV1CCE9CA2']){
  assert.equal(m.matchesProduct(product,{q}),true,q);assert.equal(m.matchesProduct({...product,productCode:'E4210',legacyProductCode:'EV-99999999',name:q},{q}),false);
  assert.deepEqual(m.adminInventoryProducts([product,{...product,id:'wrong',productCode:'E4210',legacyProductCode:null,name:q}],{q}),[product]);
 }
 for(const q of ['E42','E4210','E0','E0421','E 421','E421x','E-421','E9007199254740992','EV-1CCE9CA'])assert.equal(m.matchesProduct(product,{q}),false,q);
 for(const q of ['PRL','beige','quarter zip','long sleeve'])assert.equal(m.matchesProduct(product,{q}),true,q);
 assert.equal(m.normalizedProductCode('E10000'),'E10000');assert.equal(m.matchesProduct(product,{q:'E421',size:'XL'}),false);
});
test('short and legacy searches preserve draft, deleted, hidden and SOLD/archive visibility rules',()=>{
 const taxonomy={categories:[],features:[],groups:[]},now=Date.parse('2026-11-27');
 for(const q of ['E421','EV-1CCE9CA2']){
  const input=m.listingRequest(new URLSearchParams({q}));
  for(const hidden of [{...product,status:'draft'},{...product,deletedAt:'2026-11-27'},{...product,soldHidden:true,soldAt:'2026-11-27',groups:[{...product.groups[0],qty:0}]},{...product,soldAt:'2025-01-01',groups:[{...product.groups[0],qty:0}]}])assert.equal(m.listingPage([hidden],taxonomy,input,now).products.length,0);
  const sold={...product,soldAt:'2026-11-27',groups:[{...product.groups[0],qty:0}]};assert.equal(m.listingPage([sold],taxonomy,{...input,archive:true},now).products.length,1);
 }
 const publicData=m.publicProductDetail(product);assert.equal(publicData.productCode,'E421');assert.equal(publicData.legacyProductCode,'EV-1CCE9CA2');
});
test('admin and customer display/copy use the short code, while caption wording and optional price remain exact',()=>{
 for(const admin of [true,false]){const html=renderToStaticMarkup(React.createElement(m.ProductCode,{product,admin,caption:admin}));assert.match(html,/E421/);assert.match(html,admin?/Copy Code/:/>Copy</);assert.doesNotMatch(html,/EV-1CCE9CA2|fixture/);}
 for(const showPrice of [false,true]){const old=m.instagramCaption({...product,productCode:product.legacyProductCode},{showPrice}),short=m.instagramCaption(product,{showPrice});assert.equal(short,old.replace('Cari kode: EV-1CCE9CA2','Cari kode: E421'));assert.equal(short.includes('Price:'),showPrice);}
 const multi={...product,colorVariants:[{id:'n',name:'Navy',active:true},{id:'c',name:'Cream',active:true}],groups:[{...product.groups[0],colorVariantId:'n'},{...product.groups[0],id:'cream',colorVariantId:'c',fits:['L']}]};
 assert.equal(m.publicProduct(multi).productCode,'E421');assert.match(m.instagramCaption({...multi,selectedColorVariantId:'c'}),/Size Fit to L[\s\S]*Cari kode: E421/);
});

test('an interrupted backfill rolls back schema and ledger together, then retries safely',async()=>{
 const partial=createClient({url:'file:'+dir+'/partial.db'});
 try{await migrate(partial,pathToFileURL(dir+'/before/'));await partial.execute("INSERT INTO products(id,shortcode,instagram_url,name,created_at,updated_at) VALUES('partial','partial','','Partial','2026-01-01','2026-01-01')");await partial.execute("CREATE TRIGGER fixture_fail_backfill BEFORE UPDATE ON products BEGIN SELECT RAISE(ABORT,'SIMULATED_BACKFILL_FAILURE'); END;");
  await assert.rejects(migrate(partial,new URL('../migrations/',import.meta.url)),/SIMULATED_BACKFILL_FAILURE/);assert.ok(!(await partial.execute("PRAGMA table_info('products')")).rows.some(r=>r.name==='public_number'));assert.equal((await partial.execute({sql:'SELECT COUNT(*) n FROM elite_migrations WHERE name=?',args:[migration]})).rows[0].n,0);
  await partial.execute('DROP TRIGGER fixture_fail_backfill');await migrate(partial,new URL('../migrations/',import.meta.url));assert.equal((await partial.execute('SELECT public_number FROM products')).rows[0].public_number,1);assert.deepEqual((await migrate(partial,new URL('../migrations/',import.meta.url))).pending,[]);
 }finally{partial.close();}
});
