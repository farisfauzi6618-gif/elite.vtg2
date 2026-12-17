import test,{after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import sharp from 'sharp';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {migrate} from '../scripts/migration-core.mjs';

const dir=await mkdtemp(path.join(os.tmpdir(),'elite-public-media-'));
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+path.join(dir,'fixture.db'),TURSO_AUTH_TOKEN:'',SITE_ORIGIN:'https://elite.test',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:path.join(dir,'files'),BLOB_READ_WRITE_TOKEN:'',BLOB_STORE_ID:'',PRODUCT_MEDIA_READ_WRITE_TOKEN:'SIMULATED_PUBLIC_STORE',PRODUCT_MEDIA_DISABLED:'',VERCEL_ENV:'production'});delete process.env.VERCEL;
await mkdir('.test-runtime/tests',{recursive:true});const output=path.resolve('.test-runtime/tests/public-product-media.mjs');
await build({stdin:{contents:`import {publicProductMediaUrl as mediaUrl} from './modules/catalog/public-product-media';import {photoPreview} from './modules/catalog/photo-preview';export {productCoverMediaJobs,prepareProductCoverMedia} from './modules/catalog/prepare-product-media';export {publicProductImageResponse} from './modules/catalog/public-product-media';export {PUBLIC_MEDIA_FILE_LIMIT,PUBLIC_MEDIA_TOTAL_LIMIT,PUBLIC_MEDIA_COVER_RESERVE,withdrawPublicProductMedia,retryWithdrawnProductMedia} from './modules/catalog/public-product-media';export const publicProductMediaUrl=(key,size)=>mediaUrl(key,size,photoPreview);export {getSqlClient} from './lib/database';export {storage} from './lib/storage';export {GET as publicImage} from './app/api/product-images/[key]/route';export {saveProduct} from './modules/catalog/catalog-service';export {trashProduct} from './modules/catalog/product-trash';export {readProduct} from './modules/catalog/server';export {withReadyProductMedia} from './modules/catalog/ready-product-media';export {publicPhotoUrl} from './modules/catalog/photo-url';export {calls,reset,configure} from '@vercel/blob';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',outfile:output,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'isolate',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}));b.onResolve({filter:/^@vercel\/blob$/},()=>({path:'mock',namespace:'blob'}));b.onLoad({filter:/.*/,namespace:'blob'},()=>({loader:'js',contents:`export const calls=[];let options={};export function reset(){calls.length=0;options={};}export function configure(value){options=value;}export class BlobNotFoundError extends Error{};export async function put(key,bytes,opts){calls.push({operation:'put',key,bytes:Buffer.from(bytes),options:opts});await options.beforePut?.();if(options.failPut)throw Error('SIMULATED outage');return {url:options.badUrl?'https://untrusted.invalid/image.webp':'https://simulation.public.blob.vercel-storage.com/'+key};}export async function del(key,opts){calls.push({operation:'del',key,options:opts});if(options.failDelete)throw Error('SIMULATED deletion outage');}export async function head(){throw Error('Unexpected head');}export async function get(){throw Error('Unexpected original Blob read');}` }));}}]});
const m=await import(pathToFileURL(output)),client=m.getSqlClient();await migrate(client,new URL('../migrations/',import.meta.url));
let key,id;
const pixels=Buffer.alloc(1400*1700*3);let random=456;for(let i=0;i<pixels.length;i++){random=(random*1664525+1013904223)>>>0;pixels[i]=random>>>24}
const original=await sharp(pixels,{raw:{width:1400,height:1700,channels:3}}).jpeg({quality:94}).withMetadata({exif:{IFD0:{Artist:'SIMULATED PRIVATE CAMERA METADATA'}}}).toBuffer();
async function seed(status='published',photo=original){const pid=crypto.randomUUID(),photoKey=crypto.randomUUID();await m.storage.put(photoKey,photo,{httpMetadata:{contentType:'image/jpeg'}});await client.execute({sql:"INSERT INTO photos(key,content_type,size,source,created_at) VALUES(?,'image/jpeg',?,'simulation','2026-10-26')",args:[photoKey,photo.length]});await client.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,brand,category,color,price,condition,defects,photo_key,photo_keys,status,reviewed,created_at,updated_at) VALUES(?,?,'','SIMULATED','Polo Ralph Lauren','Polo','Navy',185000,'Excellent','None',?,? ,?,1,'2026-10-26','2026-10-26')",args:[pid,pid,photoKey,JSON.stringify([photoKey]),status]});await client.execute({sql:"INSERT INTO size_groups(id,product_id,fits,qty,revision) VALUES(?,?,'[\"M\"]',1,0)",args:['g-'+pid,pid]});return {id:pid,key:photoKey}}
beforeEach(async()=>{m.reset();process.env.PRODUCT_MEDIA_READ_WRITE_TOKEN='SIMULATED_PUBLIC_STORE';process.env.PRODUCT_MEDIA_DISABLED='';process.env.VERCEL_ENV='production';await client.execute('DELETE FROM photo_public_derivatives');await client.execute('DELETE FROM size_groups');await client.execute('DELETE FROM products');({key,id}=await seed());});
after(async()=>{client.close();assert.equal(path.dirname(dir),os.tmpdir());assert.ok(path.basename(dir).startsWith('elite-public-media-'));await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});await rm(output,{force:true})});

test('public route redirects small metadata-stripped rendition; repeat requests reuse stable URL without upload/head',async()=>{
 const context={params:Promise.resolve({key})},request=new Request('https://elite.test/api/product-images/'+key+'?size=cardSmall');
 const response=await m.publicImage(request,context);assert.equal(response.status,307);assert.equal((await response.arrayBuffer()).byteLength,0);assert.equal(response.headers.get('Cache-Control'),'private, max-age=60');assert.equal(response.headers.get('Vercel-CDN-Cache-Control'),'public, s-maxage=60, must-revalidate');assert.equal(response.headers.get('Set-Cookie'),null);
 const upload=m.calls.find(c=>c.operation==='put'),metadata=await sharp(upload.bytes).metadata();assert.equal(upload.options.access,'public');assert.equal(upload.options.token,'SIMULATED_PUBLIC_STORE');assert.equal(upload.options.allowOverwrite,false);assert.equal(metadata.width,395);assert.equal(metadata.height,480);assert.equal(metadata.exif,undefined);assert.ok(upload.bytes.length<=m.PUBLIC_MEDIA_FILE_LIMIT);assert.ok(upload.bytes.length<original.length);
 for(let i=0;i<5;i++)assert.equal(await m.publicProductMediaUrl(key,'cardSmall'),response.headers.get('Location'));
 assert.equal(m.calls.filter(c=>c.operation==='put').length,1);
 const row=(await client.execute('SELECT * FROM photo_public_derivatives')).rows[0];assert.equal(row.state,'ready');assert.equal(row.byte_size,upload.bytes.length);
});
async function publicationReads(work){
 const execute=client.execute;let reads=0;
 client.execute=function(statement,...rest){const sql=typeof statement==='string'?statement:statement.sql;if(sql.startsWith('SELECT r.product_id FROM photo_public_references'))reads++;return execute.call(this,statement,...rest)};
 try{return {value:await work(),reads}}finally{client.execute=execute}
}
test('ready CDN delivery checks publication once per origin request, including conditional requests',async()=>{
 const context={params:Promise.resolve({key})},url='https://elite.test/api/product-images/'+key+'?size=thumb',first=await m.publicImage(new Request(url),context);assert.equal(first.status,307);
 for(let i=0;i<3;i++){
  const result=await publicationReads(()=>m.publicImage(new Request(url),context));assert.equal(result.value.status,307);assert.equal(result.value.headers.get('Location'),first.headers.get('Location'));assert.equal(result.reads,1);
 }
 const conditional=await publicationReads(()=>m.publicImage(new Request(url,{headers:{'If-None-Match':first.headers.get('ETag')}}),context));assert.equal(conditional.value.status,304);assert.equal(conditional.reads,1);assert.equal(conditional.value.headers.get('Vercel-CDN-Cache-Control'),'public, s-maxage=60, must-revalidate');assert.equal(m.calls.filter(call=>call.operation==='put').length,1);
});
test('ready URLs and old validators cannot bypass fresh draft, deletion or inactive-color checks',async()=>{
 const context={params:Promise.resolve({key})},url='https://elite.test/api/product-images/'+key+'?size=thumb',first=await m.publicImage(new Request(url),context);assert.equal(first.status,307);
 const headers={'If-None-Match':first.headers.get('ETag'),'X-Published-Photo':'true','X-Skip-Publication':'true',Cookie:'elite_admin=forged'};
 for(const sql of ["UPDATE products SET status='draft' WHERE id=?","UPDATE products SET deleted_at='2026-10-29' WHERE id=?"]){
  await client.execute({sql:"UPDATE products SET status='published',deleted_at=NULL WHERE id=?",args:[id]});await client.execute({sql,args:[id]});const result=await publicationReads(()=>m.publicImage(new Request(url+'&published=1&skipPublication=1',{headers}),context));assert.equal(result.value.status,404);assert.equal(result.reads,1);assert.equal(result.value.headers.get('Location'),null);assert.equal(result.value.headers.get('Vercel-CDN-Cache-Control'),null);assert.equal(await m.publicProductMediaUrl(key,'thumb'),null);
 }
 const color=await seed('draft'),parent=await seed(),variant={id:crypto.randomUUID(),name:'Cream',active:true,photoKey:color.key,photoKeys:[color.key],swatchImage:color.key};await client.execute({sql:'UPDATE products SET color_variants=? WHERE id=?',args:[JSON.stringify([variant]),parent.id]});
 const colorUrl='https://elite.test/api/product-images/'+color.key+'?size=thumb',colorContext={params:Promise.resolve({key:color.key})},active=await m.publicImage(new Request(colorUrl),colorContext);assert.equal(active.status,307);
 await client.execute({sql:'UPDATE products SET color_variants=? WHERE id=?',args:[JSON.stringify([{...variant,active:false}]),parent.id]});const inactive=await publicationReads(()=>m.publicImage(new Request(colorUrl,{headers:{'If-None-Match':active.headers.get('ETag')}}),colorContext));assert.equal(inactive.value.status,404);assert.equal(inactive.reads,1);assert.equal(inactive.value.headers.get('Location'),null);
});
test('server preview fallback still checks publication once and keeps its original cache policy',async()=>{
 process.env.PRODUCT_MEDIA_READ_WRITE_TOKEN='';const context={params:Promise.resolve({key})},url='https://elite.test/api/product-images/'+key+'?size=cardSmall';
 const result=await publicationReads(()=>m.publicImage(new Request(url),context));assert.equal(result.value.status,200);assert.equal(result.reads,1);assert.equal(result.value.headers.get('Cache-Control'),'private, max-age=86400, immutable');assert.equal(result.value.headers.get('Vercel-CDN-Cache-Control'),'public, s-maxage=60, must-revalidate');assert.equal(result.value.headers.get('Content-Type'),'image/webp');assert.equal(m.calls.length,0);
 await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});const hidden=await publicationReads(()=>m.publicImage(new Request(url,{headers:{'If-None-Match':result.value.headers.get('ETag')}}),context));assert.equal(hidden.value.status,404);assert.equal(hidden.reads,1);
});
test('draft, unattached proof, inactive colors and deleted products never upload even with public token',async()=>{
 const draft=await seed('draft'),proof=crypto.randomUUID(),inactive=crypto.randomUUID();await client.execute({sql:'UPDATE products SET color_variants=? WHERE id=?',args:[JSON.stringify([{id:'color',name:'Cream',active:false,photoKey:inactive,photoKeys:[inactive],swatchImage:inactive}]),id]});
 for(const value of [draft.key,proof,inactive])assert.equal(await m.publicProductMediaUrl(value,'thumb'),null);
 await client.execute({sql:"UPDATE products SET deleted_at='2026-10-26' WHERE id=?",args:[id]});assert.equal(await m.publicProductMediaUrl(key,'thumb'),null);assert.equal(m.calls.length,0);
});
test('active color galleries and swatches are eligible; removing a color withdraws derivatives',async()=>{
 const color=await seed('draft');await client.execute({sql:'UPDATE products SET color_variants=? WHERE id=?',args:[JSON.stringify([{id:'color',name:'Cream',active:true,photoKey:color.key,photoKeys:[color.key],swatchImage:color.key}]),id]});
 assert.ok(await m.publicProductMediaUrl(color.key,'thumb'));await client.execute({sql:'UPDATE products SET color_variants=? WHERE id=?',args:['[]',id]});await m.withdrawPublicProductMedia([color.key]);assert.ok(m.calls.some(c=>c.operation==='del'));assert.equal((await client.execute('SELECT * FROM photo_public_derivatives')).rows.length,0);
});
test('multiple Function contenders reserve one generation, with existing preview fallback while it builds',async()=>{
 let release,started;const barrier=new Promise(r=>{started=r}),hold=new Promise(r=>{release=r});m.configure({beforePut:async()=>{started();await hold}});const first=m.publicProductMediaUrl(key,'thumb');await barrier;const second=await m.publicProductMediaUrl(key,'thumb');assert.equal(second,null);release();assert.ok(await first);assert.equal(m.calls.filter(c=>c.operation==='put').length,1);
});
test('unpublish while upload runs never activates it and removes the uploaded derivative',async()=>{
 m.configure({beforePut:async()=>{await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});await m.withdrawPublicProductMedia([key]);}});assert.equal(await m.publicProductMediaUrl(key,'cardSmall'),null);assert.ok(m.calls.some(c=>c.operation==='del'));assert.equal((await client.execute("SELECT * FROM photo_public_derivatives WHERE state='ready'")).rows.length,0);
});
test('shared references keep CDN asset until the last published reference is removed',async()=>{
 await m.publicProductMediaUrl(key,'thumb');const shared=await seed();await client.execute({sql:'UPDATE products SET photo_key=?,photo_keys=? WHERE id=?',args:[key,JSON.stringify([key]),shared.id]});await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});await m.withdrawPublicProductMedia([key]);assert.equal(m.calls.filter(c=>c.operation==='del').length,0);await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[shared.id]});await m.withdrawPublicProductMedia([key]);assert.equal(m.calls.filter(c=>c.operation==='del').length,1);
});
test('failed revocation stays durable and counts toward budget until bounded retry succeeds',async()=>{
 await m.publicProductMediaUrl(key,'thumb');await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});m.configure({failDelete:true});await m.withdrawPublicProductMedia([key]);assert.equal((await client.execute('SELECT state FROM photo_public_derivatives')).rows[0].state,'revoked');m.configure({});await m.retryWithdrawnProductMedia();assert.equal((await client.execute('SELECT * FROM photo_public_derivatives')).rows.length,0);
});
test('withdrawing a gallery deletes its presets in one Blob batch rather than serial file requests',async()=>{
 for(const size of ['thumb','cardSmall','card'])assert.ok(await m.publicProductMediaUrl(key,size));
 await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});await m.withdrawPublicProductMedia([key]);
 const deletes=m.calls.filter(call=>call.operation==='del');assert.equal(deletes.length,1);assert.equal(deletes[0].key.length,3);assert.equal((await client.execute('SELECT * FROM photo_public_derivatives')).rows.length,0);
});
test('256 MiB budget uses an atomic lease reservation and gracefully retains old delivery when full',async()=>{
 await client.execute({sql:"INSERT INTO photo_public_derivatives VALUES(?,?,?,'ready',?,?,?, ?,?)",args:[crypto.randomUUID(),'card','preview-v1',crypto.randomUUID(),'simulation.webp','https://simulation.public.blob.vercel-storage.com/simulation.webp',m.PUBLIC_MEDIA_TOTAL_LIMIT,Date.now()]});assert.equal(await m.publicProductMediaUrl(key,'thumb'),null);assert.equal(m.calls.length,0);
});
test('small/undecodable originals and overly large renditions never get copied into public storage',async()=>{
 const small=await seed('published',await sharp({create:{width:80,height:120,channels:3,background:'#082039'}}).jpeg().toBuffer());assert.equal(await m.publicProductMediaUrl(small.key,'thumb'),null);const broken=await seed('published',Buffer.alloc(20000));assert.equal(await m.publicProductMediaUrl(broken.key,'card'),null);assert.equal(await m.publicProductMediaUrl(key,'detail'),null);assert.equal(m.calls.filter(c=>c.operation==='put').length,0);
});
test('storage outage, invalid destination, missing token, preview environment and kill switch keep fallback working',async()=>{
 m.configure({failPut:true});assert.equal(await m.publicProductMediaUrl(key,'thumb'),null);m.reset();m.configure({badUrl:true});assert.equal(await m.publicProductMediaUrl(key,'cardSmall'),null);m.reset();
 for(const setting of [{PRODUCT_MEDIA_READ_WRITE_TOKEN:''},{PRODUCT_MEDIA_READ_WRITE_TOKEN:'SIMULATED_PUBLIC_STORE',VERCEL_ENV:'preview'},{VERCEL_ENV:'production',PRODUCT_MEDIA_DISABLED:'1'}]){Object.assign(process.env,setting);assert.equal(await m.publicProductMediaUrl(key,'card'),null)}assert.equal(m.calls.length,0);
});
test('admin save unpublish and trash withdraw derivatives without changing stock/original; trash remains idempotent',async()=>{
 await m.publicProductMediaUrl(key,'thumb');const product=await m.readProduct(id);await m.saveProduct({...product,status:'draft'},'SIMULATED_OWNER');assert.equal((await client.execute('SELECT * FROM photo_public_derivatives')).rows.length,0);assert.deepEqual(Buffer.from(await (await m.storage.get(key)).arrayBuffer()),original);assert.equal((await m.readProduct(id)).groups[0].qty,1);
 await client.execute({sql:"UPDATE products SET status='published' WHERE id=?",args:[id]});await m.publicProductMediaUrl(key,'thumb');const current=await m.readProduct(id),result=await m.trashProduct({id,version:current.version,confirmed:true},'SIMULATED_OWNER');assert.ok(result.deletedAt);assert.equal((await client.execute('SELECT * FROM photo_public_derivatives')).rows.length,0);assert.equal((await m.trashProduct({id,version:current.version,confirmed:true},'SIMULATED_OWNER')).deletedAt,result.deletedAt);
});

test('catalog delivers only ready published derivatives in one read, with no generation or private URL leak',async()=>{
 const product=await m.readProduct(id),fallback='/api/product-images/'+key+'?size=cardSmall';
 let value=(await m.withReadyProductMedia([product]))[0];assert.equal(m.publicPhotoUrl(key,'cardSmall',value.photoUrls),fallback);assert.equal(m.calls.length,0);
 const url=await m.publicProductMediaUrl(key,'cardSmall');m.reset();
 const original=client.execute;let reads=0;
 client.execute=function(statement){reads++;return original.call(this,statement)};
 try{value=(await m.withReadyProductMedia(Array.from({length:40},()=>product)))[0]}finally{client.execute=original}
 assert.equal(reads,1);assert.equal(m.publicPhotoUrl(key,'cardSmall',value.photoUrls),url);assert.equal(m.publicPhotoUrl(key,'detail',value.photoUrls),'/api/product-images/'+key+'?size=detail');assert.equal(m.calls.length,0);
 await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});
 const revoked=(await m.withReadyProductMedia([value]))[0];assert.equal(m.publicPhotoUrl(key,'cardSmall',revoked.photoUrls),fallback);
 for(const bad of ['https://evil.test/photo.webp',url+'?secret=value',url.replace('/'+key+'/', '/'+crypto.randomUUID()+'/'),url.replace('/cardSmall-', '/detail-')])assert.equal(m.publicPhotoUrl(key,'cardSmall',{[key]:{cardSmall:bad}}),fallback);
});
test('catalog media outage and disabled publishing fall back without retaining stale ready URLs',async()=>{
 const product=await m.readProduct(id),url=await m.publicProductMediaUrl(key,'card');const value=(await m.withReadyProductMedia([product]))[0];assert.equal(value.photoUrls[key].card,url);
 const execute=client.execute;client.execute=async()=>{throw Error('SIMULATED read outage')};
 try{assert.equal((await m.withReadyProductMedia([value]))[0].photoUrls,undefined)}finally{client.execute=execute}
 process.env.PRODUCT_MEDIA_DISABLED='1';assert.equal((await m.withReadyProductMedia([value]))[0].photoUrls,undefined);
});

test('ready media uses complete primary-key lookups instead of the state cleanup index',async()=>{
 const product=await m.readProduct(id);await m.publicProductMediaUrl(key,'thumb');
 const execute=client.execute;let statement;
 client.execute=function(query,...rest){if(typeof query==='object'&&query.sql.includes('photo_public_derivatives'))statement=query;return execute.call(this,query,...rest)};
 let result;
 try{result=(await m.withReadyProductMedia([product]))[0]}finally{client.execute=execute}
 assert.ok(result.photoUrls[key].thumb);assert.ok(statement);
 const plan=await client.execute({sql:'EXPLAIN QUERY PLAN '+statement.sql,args:statement.args});
 const steps=plan.rows.map(row=>String(row.detail)).join('\n');
 assert.match(steps,/SEARCH d USING INDEX .*\(photo_key=\? AND preset=\? AND pipeline=\?\)/);
 assert.doesNotMatch(steps,/photo_public_derivatives_cleanup/);
 // The live publication gate still applies to a previously ready rendition.
 await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[id]});
 assert.equal((await m.withReadyProductMedia([result]))[0].photoUrls[key],undefined);
});

async function fillBudget(bytes){await client.execute({sql:"INSERT INTO photo_public_derivatives VALUES(?,?,?,'ready',?,?,?, ?,?)",args:[crypto.randomUUID(),'card','preview-v1',crypto.randomUUID(),'simulation.webp','https://simulation.public.blob.vercel-storage.com/simulation.webp',bytes,Date.now()]})}
async function countWriteTransactions(work){const original=client.transaction;let count=0;client.transaction=function(...args){count++;return original.apply(this,args)};try{await work();return count}finally{client.transaction=original}}
test('the formerly saturated 128 MiB production occupancy can now admit a new cover without deleting anything',async()=>{
 await fillBudget(133802990);assert.equal(m.PUBLIC_MEDIA_TOTAL_LIMIT,256*1024*1024);
 assert.ok(await m.publicProductMediaUrl(key,'cardSmall'));
 assert.equal((await client.execute('SELECT COUNT(*) n FROM photo_public_derivatives')).rows[0].n,2);
 assert.equal((await client.execute('SELECT qty FROM size_groups')).rows[0].qty,1);
 assert.deepEqual(Buffer.from(await (await m.storage.get(key)).arrayBuffer()),original);
});
test('detail reservations preserve 32 MiB of cover headroom while cards can still be prepared',async()=>{
 await fillBudget(m.PUBLIC_MEDIA_TOTAL_LIMIT-m.PUBLIC_MEDIA_COVER_RESERVE-m.PUBLIC_MEDIA_FILE_LIMIT+1);
 const writes=await countWriteTransactions(async()=>assert.equal(await m.publicProductMediaUrl(key,'detail'),null));
 assert.equal(writes,0);assert.ok(await m.publicProductMediaUrl(key,'thumb'));assert.equal(m.calls.filter(c=>c.operation==='put').length,1);
});
test('a full budget does not acquire write transactions or repeatedly check capacity for the same missing rendition',async()=>{
 await fillBudget(m.PUBLIC_MEDIA_TOTAL_LIMIT);const execute=client.execute;let capacityReads=0;
 client.execute=function(query,...rest){if(query==='SELECT bytes FROM photo_public_budget WHERE id=1')capacityReads++;return execute.call(this,query,...rest)};
 try{const count=await countWriteTransactions(async()=>{for(let i=0;i<5;i++)assert.equal(await m.publicProductMediaUrl(key,'thumb'),null)});assert.equal(count,0);assert.equal(capacityReads,1);assert.equal(m.calls.length,0)}finally{client.execute=execute}
});
test('the atomic in-transaction check still prevents an overshoot when the early budget read is stale',async()=>{
 await fillBudget(m.PUBLIC_MEDIA_TOTAL_LIMIT);const execute=client.execute;let stale=false;
 client.execute=function(query,...rest){if(query==='SELECT bytes FROM photo_public_budget WHERE id=1'&&!stale){stale=true;return Promise.resolve({rows:[{bytes:0}]})}return execute.call(this,query,...rest)};
 try{assert.equal(await m.publicProductMediaUrl(key,'cardSmall'),null);assert.equal(m.calls.filter(c=>c.operation==='put').length,0);assert.equal(Number((await execute.call(client,'SELECT bytes FROM photo_public_budget WHERE id=1')).rows[0].bytes),m.PUBLIC_MEDIA_TOTAL_LIMIT)}finally{client.execute=execute}
});
test('short retry cooldown recovers after an outage, and ready assets from another instance immediately bypass the cooldown',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});m.configure({failPut:true});assert.equal(await m.publicProductMediaUrl(key,'thumb'),null);
 m.configure({});assert.equal(await m.publicProductMediaUrl(key,'thumb'),null);assert.equal(m.calls.filter(c=>c.operation==='put').length,1);
 t.mock.timers.tick(10001);const url=await m.publicProductMediaUrl(key,'thumb');assert.ok(url);
 assert.equal(m.calls.filter(c=>c.operation==='put').length,2);
 const second=await seed();m.configure({failPut:true});assert.equal(await m.publicProductMediaUrl(second.key,'thumb'),null);
 const pathname=`products/preview-v1/${second.key}/thumb-${crypto.randomUUID()}.webp`,ready='https://simulation.public.blob.vercel-storage.com/'+pathname;
 await client.execute({sql:"INSERT INTO photo_public_derivatives VALUES(?,?,?,'ready',?,?,?,?,?)",args:[second.key,'thumb','preview-v1',crypto.randomUUID(),pathname,ready,123,Date.now()]});
 assert.equal(await m.publicProductMediaUrl(second.key,'thumb'),ready);
 await client.execute({sql:"UPDATE products SET status='draft' WHERE id=?",args:[second.id]});assert.equal(await m.publicProductMediaUrl(second.key,'thumb'),null);
});
test('a source that cannot produce an eligible public rendition is not repeatedly leased and transformed',async()=>{
 const small=await seed('published',await sharp({create:{width:80,height:120,channels:3,background:'#082039'}}).jpeg().toBuffer());
 const count=await countWriteTransactions(async()=>{for(let i=0;i<4;i++)assert.equal(await m.publicProductMediaUrl(small.key,'thumb'),null)});
 assert.equal(count,1);assert.equal(m.calls.filter(c=>c.operation==='put').length,0);
});
test('cover preparation is bounded, skips detail/gallery originals and preserves unpublished/stockless colors',async()=>{
 const p=await m.readProduct(id);const gallery=await seed('draft'),inactive=await seed('draft');
 const product={...p,photoKeys:[key,gallery.key],colorVariants:[{id:'active',active:true,photoKey:gallery.key},{id:'inactive',active:false,photoKey:inactive.key}],groups:[...p.groups,{id:'active-stock',colorVariantId:'active',qty:1},{id:'hidden-stock',colorVariantId:'inactive',qty:1}]};
 const jobs=m.productCoverMediaJobs(product);assert.ok(jobs.length<=6);assert.ok(jobs.every(j=>j.size!=='detail'&&j.key!==inactive.key));assert.deepEqual(jobs.slice(0,2).map(j=>j.size),['cardSmall','cardSmall']);
 assert.deepEqual(m.productCoverMediaJobs({...product,status:'draft'}),[]);assert.deepEqual(m.productCoverMediaJobs({...product,groups:[]}),[]);
 const beforeOriginal=Buffer.from(await (await m.storage.get(key)).arrayBuffer());await m.prepareProductCoverMedia(p);
 const rows=(await client.execute('SELECT photo_key,preset FROM photo_public_derivatives')).rows;
 assert.deepEqual(new Set(rows.map(r=>r.preset)),new Set(['cardSmall','thumb','card']));assert.ok(rows.every(r=>r.photo_key===key));
 const puts=m.calls.filter(c=>c.operation==='put').length;await m.prepareProductCoverMedia(p);assert.equal(m.calls.filter(c=>c.operation==='put').length,puts);
 assert.deepEqual(Buffer.from(await (await m.storage.get(key)).arrayBuffer()),beforeOriginal);
});


test('a failed source read is not repeated during public publishing fallback in the same request',async()=>{
 let reads=0;const error=new Error('SIMULATED source timeout');
 await assert.rejects(m.publicProductImageResponse(new Request('https://elite.test/api/product-images/'+key+'?size=cardSmall'),key,async()=>{reads++;throw error}),error);
 assert.equal(reads,1);assert.equal(m.calls.filter(c=>c.operation==='put').length,0);
});
