import test,{after} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {mkdtemp,mkdir,readFile,writeFile,rm,readdir,copyFile} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';import {migrate} from '../scripts/migration-core.mjs';import {createClient} from '@libsql/client';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-product-code-')),url='file:'+dir+'/test.db';Object.assign(process.env,{TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:'',SITE_ORIGIN:'https://elite.test',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:dir+'/files',AUTH_SECRET:'a'.repeat(64),CONFIG_SECRET:'b'.repeat(64),TEAM_ACCESS_SECRET:'c'.repeat(64),BLOB_READ_WRITE_TOKEN:'',BLOB_STORE_ID:''});delete process.env.VERCEL;
await mkdir('.test-runtime',{recursive:true});const output=path.resolve('.test-runtime/product-code.mjs');
await build({stdin:{contents:"export * from './modules/catalog/product-code';export {instagramCaption} from './modules/catalog/instagram-caption';export {ProductCode} from './components/product-code';export {matchesProduct,publicProduct} from './modules/catalog/catalog-types';export {adminInventoryProducts} from './modules/catalog/admin-inventory';export {listingPage,listingRequest} from './modules/catalog/catalog-listing-page';export {createManualDraft} from './modules/catalog/catalog-service';export {getSqlClient} from './lib/database';export {readProduct,readProducts} from './modules/catalog/server';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',outfile:output,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
const m=await import(pathToFileURL(output)),db=m.getSqlClient();
// Seed history before release_0030, so the real migration's backfill is tested.
await mkdir(dir+'/previous');for(const f of await readdir(new URL('../migrations/',import.meta.url)))if(f.endsWith('.sql')&&f!=='release_0030_product_codes.sql'&&f!=='release_0031_short_product_codes.sql')await copyFile(new URL('../migrations/'+f,import.meta.url),dir+'/previous/'+f);
await migrate(db,pathToFileURL(dir+'/previous/'));
async function seed(id,{qty=1,status='published',deleted=false}={}){
 await db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,brand,category,color,price,condition,status,deleted_at,created_at,updated_at) VALUES(?,?,'','Local Polo','EVINRUDE','Polo','Navy',200000,'Excellent',?,?,'2026-11-27','2026-11-27')",args:[id,id,status,deleted?'2026-11-27':null]});
 await db.execute({sql:"INSERT INTO size_groups(id,product_id,label,fits,qty) VALUES(?,?,'M','[\"M\"]',?)",args:[id+'-g',id,qty]});return id;
}
const existing='1cce9ca2-1d95-48f0-be3f-a4b7b0d3e9fe',collider='1cce9ca2-ffff-48f0-be3f-a4b7b0d3e9fe',sold='dddddddd-1111-4111-8111-111111111111',draft='eeeeeeee-1111-4111-8111-111111111111',deleted='ffffffff-1111-4111-8111-111111111111';
await seed(collider);await seed(existing);await seed(sold,{qty:0});await seed(draft,{status:'draft'});await seed(deleted,{status:'draft',deleted:true});
await migrate(db,new URL('../migrations/',import.meta.url));
const row=async id=>(await db.execute({sql:'SELECT * FROM products WHERE id=?',args:[id]})).rows[0];
after(async()=>{db.close();await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});await rm(output,{force:true});});
test('migration gives existing available products deterministic unique codes, excluding historical SOLD/draft/trash',async()=>{
 assert.equal((await row(existing)).public_code,'EV-1CCE9CA2');assert.equal((await row(collider)).public_code,'EV-X'+collider.replaceAll('-','').toUpperCase());
 for(const id of [sold,draft,deleted])assert.equal((await row(id)).public_code,null);
 const codes=(await db.execute('SELECT public_code FROM products WHERE public_code IS NOT NULL')).rows.map(r=>r.public_code);assert.equal(new Set(codes).size,codes.length);
 const result=await migrate(db,new URL('../migrations/',import.meta.url));assert.deepEqual(result.pending,[]);
});
test('real new draft creation receives a permanent short code while legacy issuance still waits for availability',async()=>{
 const key=crypto.randomUUID(),first=await m.createManualDraft({draftId:key}),again=await m.createManualDraft({draftId:key});assert.equal(first.product.id,again.product.id);assert.match(first.product.productCode,/^E[1-9][0-9]*$/);assert.equal(first.product.productCode,again.product.productCode);
 await db.execute({sql:'UPDATE size_groups SET qty=1 WHERE product_id=?',args:[first.product.id]});assert.equal((await row(first.product.id)).public_code,null);
 await db.execute({sql:"UPDATE products SET status='published' WHERE id=?",args:[first.product.id]});assert.equal((await row(first.product.id)).public_code,'EV-'+first.product.id.slice(0,8).toUpperCase());
});
test('issued code survives title, price, SOLD, soft-delete, restoration and stock updates; cannot be changed, cleared or reassigned',async()=>{
 const original=(await row(existing)).public_code;
 for(const sql of ["UPDATE products SET name='Renamed',price=300000 WHERE id=?","UPDATE size_groups SET qty=0 WHERE product_id=?","UPDATE products SET deleted_at='2026-11-27',status='draft' WHERE id=?","UPDATE products SET deleted_at=NULL WHERE id=?","UPDATE size_groups SET qty=1 WHERE product_id=?","UPDATE products SET status='published' WHERE id=?"]){await db.execute({sql,args:[existing]});assert.equal((await row(existing)).public_code,original);}
 await assert.rejects(db.execute({sql:"UPDATE products SET public_code='EV-99999999' WHERE id=?",args:[existing]}),/Issued product code/);
 await assert.rejects(db.execute({sql:'UPDATE products SET public_code=NULL WHERE id=?',args:[existing]}),/Issued product code/);
 const fresh=crypto.randomUUID();await seed(fresh,{qty:0});await assert.rejects(db.execute({sql:'UPDATE products SET public_code=? WHERE id=?',args:[original,fresh]}),/UNIQUE/);
});
test('future prefix collisions never change issued codes, including after the original is SOLD or in trash',async()=>{
 await db.execute({sql:"UPDATE products SET deleted_at='2026-11-27',status='draft' WHERE id=?",args:[existing]});
 const id='1cce9ca2-2222-4222-8222-222222222222';await seed(id);assert.equal((await row(existing)).public_code,'EV-1CCE9CA2');assert.equal((await row(id)).public_code,'EV-X'+id.replaceAll('-','').toUpperCase());
 await db.execute({sql:"UPDATE products SET deleted_at=NULL,status='published' WHERE id=?",args:[existing]});
});
test('historical SOLD receives its first code automatically only if stock becomes available again',async()=>{assert.equal((await row(sold)).public_code,null);await db.execute({sql:'UPDATE size_groups SET qty=1 WHERE product_id=?',args:[sold]});assert.equal((await row(sold)).public_code,'EV-DDDDDDDD');});
test('legacy non-UUID identifiers receive an injective namespaced code without modifying primary keys',async()=>{for(const id of ['legacy','LEGACY']){await seed(id);assert.equal((await row(id)).public_code,'EV-L'+Buffer.from(id).toString('hex').toUpperCase());assert.equal((await row(id)).id,id);}});
test('concurrent availability transactions cannot issue the same code',async()=>{
 const second=createClient({url}),ids=['12345678-1111-4111-8111-111111111111','12345678-2222-4222-8222-222222222222'];
 try{await Promise.all(ids.map((id,i)=>(i?second:db).batch([
  {sql:"INSERT INTO products(id,shortcode,instagram_url,name,status,created_at,updated_at) VALUES(?,?,'','Concurrent fixture','published','2026-11-27','2026-11-27')",args:[id,id]},
  {sql:"INSERT INTO size_groups(id,product_id,label,fits,qty) VALUES(?,?,'M','[\"M\"]',1)",args:[id+'-g',id]}
 ],'write')));const codes=await Promise.all(ids.map(async id=>(await row(id)).public_code));assert.equal(new Set(codes).size,2);assert.ok(codes.includes('EV-12345678'));assert.ok(codes.some(c=>c.startsWith('EV-X12345678')));}finally{second.close();}
});
const product={id:existing,productCode:'EV-1CCE9CA2',name:'Local Polo',brand:'EVINRUDE',category:'Polo',color:'Navy',features:['long-sleeve'],price:200000,condition:'Excellent',status:'published',publishedAt:'2026-11-27',groups:[{id:'g',fits:['M'],qty:1,price:200000,condition:'Excellent',colorVariantId:null}]};
test('exact uppercase/lowercase/separator variants resolve to the same item before text search',()=>{
 for(const q of ['EV-1CCE9CA2','ev-1cce9ca2','EV1CCE9CA2',' ev1cce9ca2 ']){assert.equal(m.matchesProduct(product,{q}),true);assert.equal(m.matchesProduct({...product,id:'other',productCode:'EV-99999999',name:q},{q}),false);assert.deepEqual(m.adminInventoryProducts([product],{q}),[product]);}
 for(const q of ['EV-','EV','EV-1CCE','EV1CCE','EV-1CCE9CA','EV-1CCE9CAZ','EV-1CCE9CA2-other','EV-99999999'])assert.equal(m.matchesProduct(product,{q}),false,q);
 assert.equal(m.matchesProduct({...product,productCode:'EV-X'+collider.replaceAll('-','').toUpperCase()},{q:'EV-1CCE9CA2'}),false);
});
test('code lookup preserves publication, deletion and existing SOLD visibility rules',()=>{
 const q='EV-1CCE9CA2';assert.equal(m.matchesProduct({...product,status:'draft'},{q}),false);
 const taxonomy={categories:[],features:[],groups:[]},request=m.listingRequest(new URLSearchParams({q}));
 const hidden={...product,deletedAt:'2026-11-27'};
 // Production readProducts excludes deleted rows before the shared listing matcher.
 assert.equal(m.matchesProduct(hidden,{q}),false);
 const oldSold={...product,soldAt:'2025-01-01',groups:[{...product.groups[0],qty:0}]};assert.equal(m.listingPage([oldSold],taxonomy,request,Date.parse('2026-11-27')).products.length,0);
 const recent={...oldSold,soldAt:'2026-11-27'};assert.equal(m.listingPage([recent],taxonomy,{...request,archive:true},Date.parse('2026-11-27')).products.length,1);
});
test('ordinary search retains brands, aliases, colors, features and filters',()=>{
 for(const q of ['EVINRUDE','navy','long sleeve','polo'])assert.equal(m.matchesProduct(product,{q}),true,q);
 assert.equal(m.matchesProduct(product,{q:'EV-1CCE9CA2',size:'XL'}),false);assert.equal(m.matchesProduct(product,{q:'EV-1CCE9CA2',brand:'Other'}),false);
});
test('multi-color caption retains searchable codes and safe facts without publishing prices',()=>{
 const colors=[{id:'n',name:'Navy',active:true,price:200000,condition:'Excellent'},{id:'c',name:'Cream',active:true,price:300000,condition:'Good Condition'}];
 const multi={...product,colorVariants:colors,groups:[{...product.groups[0],id:'n-g',colorVariantId:'n',price:null,condition:null},{...product.groups[0],id:'c-g',colorVariantId:'c',price:null,condition:null,fits:['L']}]};
 const general=m.instagramCaption(multi);assert.match(general,/Condition: See condition per option on website/);assert.match(general,/Size Fit to See size options on website/);assert.doesNotMatch(general,/200\.000|300\.000|Price:/);
 const cream=m.instagramCaption({...multi,selectedColorVariantId:'c'});assert.match(cream,/Size Fit to L/);assert.match(cream,/Condition: Good Condition/);assert.doesNotMatch(cream,/Excellent/);assert.match(cream,/Cari kode: EV-1CCE9CA2/);
 const missing=m.instagramCaption({...product,condition:null,groups:[{...product.groups[0],condition:null,price:null}],price:null});assert.match(missing,/Condition: See condition per option on website/);assert.doesNotMatch(missing,/Price:/);
 assert.throws(()=>m.instagramCaption({...product,groups:[{...product.groups[0],qty:0}]}),/stok tersedia/);
});
test('admin/public code controls render touch-friendly button actions, copy captions only from saved available data, and hide absent codes',()=>{
 const admin=renderToStaticMarkup(React.createElement(m.ProductCode,{product,admin:true,caption:true,captionDisabled:true}));assert.match(admin,/PRODUCT CODE/);assert.match(admin,/EV-1CCE9CA2/);assert.match(admin,/Copy Code/);assert.match(admin,/Copy IG Caption/);assert.match(admin,/Tampilkan Harga di Caption/);assert.match(admin,/type="checkbox"/);assert.doesNotMatch(admin,/checked=""/);assert.match(admin,/Simpan perubahan/);assert.match(admin,/type="button"/);
 assert.equal(renderToStaticMarkup(React.createElement(m.ProductCode,{product:{...product,productCode:null},admin:true})), '');
 const customer=renderToStaticMarkup(React.createElement(m.ProductCode,{product}));assert.match(customer,/Product Code/);assert.doesNotMatch(customer,/Copy IG Caption|Tampilkan Harga di Caption|1cce9ca2-1d95/);
});
