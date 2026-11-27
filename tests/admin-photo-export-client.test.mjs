import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

await mkdir('.test-runtime',{recursive:true});
const output=path.resolve('.test-runtime/admin-photo-export-client.mjs');
await build({stdin:{contents:"export * from './modules/catalog/photo-export-client';export {shareImageFiles} from './modules/catalog/product-share';export {AdminPhotoExport} from './components/admin-photo-export';export {AdminColorVariants} from './components/admin-color-variants';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',outfile:output});
const m=await import(pathToFileURL(output));test.after(()=>rm(output,{force:true}));
const keys=Array.from({length:18},(_,i)=>'11111111-1111-4111-8111-'+String(i).padStart(12,'0'));
const png=new Uint8Array([137,80,78,71,13,10,26,10,1]);
const adapter={canShare:()=>true,share:async()=>{}};
const response=()=>new Response(png,{headers:{'content-type':'image/png'}});

for(const count of [1,6,17])test(`${count} photos retain gallery order, numbered filenames and original bytes without parallel downloads`,async()=>{
 const seen=[],progress=[];let inFlight=0,maximum=0;
 const files=await m.preparePhotoExport(keys.slice(0,count),'Polo Navy',{signal:new AbortController().signal,fetchPhoto:async(url,init)=>{seen.push(url);maximum=Math.max(maximum,++inFlight);assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');await Promise.resolve();inFlight--;return response();},onProgress:(done,total)=>progress.push([done,total])});
 assert.equal(maximum,1);assert.equal(files.length,count);assert.deepEqual(seen,keys.slice(0,count).map(k=>'/api/photos/'+k+'?export=ios'));
 for(const [i,file] of files.entries()){assert.equal(file.name,'Polo-Navy-'+String(i+1).padStart(2,'0')+'.png');assert.equal(file.type,'image/png');assert.deepEqual(new Uint8Array(await file.arrayBuffer()),png);}
 assert.deepEqual(progress.at(-1),[count,count]);
});
test('empty, invalid and excessive selections cannot fetch non-gallery assets',async()=>{
 let fetched=0;const options={signal:new AbortController().signal,fetchPhoto:async()=>{fetched++;return response()}};
 assert.deepEqual(await m.preparePhotoExport([],'',options),[]);
 for(const input of [keys,['proof/private'],['qris/key'],['https://attacker.test/a'],['../../secret']])await assert.rejects(m.preparePhotoExport(input,'',options),/Daftar foto/);
 assert.equal(fetched,0);assert.deepEqual(m.exportPhotoKeys([keys[1],keys[0],keys[1]]),[keys[1],keys[0]]);
});
test('unauthorized, missing, unreadable and oversized files stop the batch instead of sharing a partial result',async()=>{
 for(const [res,message] of [[new Response('',{status:401}),/Sesi admin/],[new Response('',{status:404}),/tidak tersedia/],[new Response('',{status:503}),/Coba lagi/],[new Response('<svg/>',{headers:{'content-type':'image/svg+xml'}}),/Format/],[new Response('',{headers:{'content-type':'image/png','content-length':String(m.PHOTO_EXPORT_FILE_BYTES+1)}}),/4 MB/],[new Response(new Uint8Array(m.PHOTO_EXPORT_FILE_BYTES+1),{headers:{'content-type':'image/png'}}),/4 MB/]]){
  const states=[],session=m.createPhotoExportSession(s=>states.push(s),async()=>res);let shared=0;
  await session.prepare([keys[0]],'Local',adapter);await session.share({...adapter,share:async()=>shared++});
  assert.equal(states.at(-1).phase,'error');assert.match(states.at(-1).message,message);assert.equal(shared,0);session.reset(false);
 }
});
test('aggregate memory limit is enforced while reading at most one extra bounded file',async()=>{
 let calls=0;await assert.rejects(m.preparePhotoExport(keys.slice(0,17),'',{
  signal:new AbortController().signal,fetchPhoto:async()=>{calls++;return new Response(new Uint8Array(m.PHOTO_EXPORT_FILE_BYTES),{headers:{'content-type':'image/jpeg'}})}
 }),/48 MB/);assert.equal(calls,13);
});
test('repeated preparation and share clicks are guarded; native share starts synchronously with ready files',async()=>{
 let release,finishShare,downloads=0,shares=0;const states=[];
 const session=m.createPhotoExportSession(s=>states.push(s),async()=>{downloads++;await new Promise(r=>release=r);return response()});
 const prepare=session.prepare([keys[0]],'Local',adapter);await session.prepare([keys[0]],'Local',adapter);assert.equal(downloads,1);assert.equal(states.at(-1).phase,'preparing');
 release();await prepare;assert.equal(states.at(-1).phase,'ready');
 const sharing={...adapter,share:files=>{shares++;assert.equal(files.files.length,1);return new Promise(r=>finishShare=r)}};
 const p=session.share(sharing);assert.equal(shares,1);await session.share(sharing);assert.equal(shares,1);finishShare();await p;
 assert.equal(states.at(-1).phase,'ready');assert.match(states.at(-1).message,/hanya tersimpan jika/);assert.equal(downloads,1);session.reset(false);
});
test('cancelled share never claims photos saved and a second click reuses the prepared batch',async()=>{
 const states=[];let downloads=0;const session=m.createPhotoExportSession(s=>states.push(s),async()=>{downloads++;return response()});
 await session.prepare(keys.slice(0,6),'Local',adapter);
 await session.share({...adapter,share:async()=>{throw new DOMException('cancelled','AbortError')}});
 assert.match(states.at(-1).message,/belum dikonfirmasi/);assert.equal(states.at(-1).phase,'ready');
 await session.share(adapter);assert.equal(downloads,6);session.reset(false);
});
test('unsupported multi-file sharing is explicit, with no downloads at all when file sharing APIs are absent',async()=>{
 for(const shareAdapter of [{}, {...adapter,canShare:()=>false}]){
  let calls=0;const states=[],session=m.createPhotoExportSession(s=>states.push(s),async()=>{calls++;return response()});
  await session.prepare(keys.slice(0,6),'Local',shareAdapter);assert.equal(states.at(-1).phase,'unsupported');assert.match(states.at(-1).message,/Safari iPhone/);assert.equal(calls,shareAdapter.share?6:0);session.reset(false);
 }
 assert.equal(await m.shareImageFiles([],adapter),'fallback');assert.equal(await m.shareImageFiles([new File([png],'x.png',{type:'image/png'})],{...adapter,share:async()=>{throw Error('Denied')}}),'fallback');
});
test('gallery changes/cancellation discard partial files and prevent a stale completion; only one gallery retains prepared files',async()=>{
 let resolve;const firstStates=[],secondStates=[];
 const first=m.createPhotoExportSession(s=>firstStates.push(s),async()=>{await new Promise(r=>resolve=r);return response()});
 const waiting=first.prepare([keys[0]],'Navy',adapter);first.reset();resolve();await waiting;assert.equal(firstStates.at(-1).phase,'idle');
 const second=m.createPhotoExportSession(s=>secondStates.push(s),async()=>response());await second.prepare([keys[1]],'Cream',adapter);
 const third=m.createPhotoExportSession(()=>{},async()=>response());await third.prepare([keys[2]],'Black',adapter);
 assert.equal(secondStates.at(-1).phase,'idle');let shared=0;await second.share({...adapter,share:async()=>shared++});assert.equal(shared,0);third.reset(false);
});
test('gallery and color exports show an exact scope, no-photo disabled state, and never submit or eagerly fetch originals',()=>{
 const empty=renderToStaticMarkup(createElement(m.AdminPhotoExport,{photoKeys:[],name:'Local',scope:'Galeri produk.'}));assert.match(empty,/Save All Photos \(0\)/);assert.match(empty,/<button[^>]+disabled=""/);assert.match(empty,/type="button"/);assert.doesNotMatch(empty,/<img|<a /);
 const colors=[{id:'navy',name:'Navy',photoKey:keys[0],photoKeys:keys.slice(0,6),active:true,hex:'#111111',swatchType:'COLOR'},{id:'cream',name:'Cream',photoKey:keys[6],photoKeys:keys.slice(6,8),active:true,hex:'#ffffff',swatchType:'COLOR'}];
 const html=renderToStaticMarkup(createElement(m.AdminColorVariants,{product:{name:'Polo',colorVariants:colors,groups:[]},disabled:false,onChange:()=>{},onBusy:()=>{}}));
 assert.match(html,/Save All Photos \(6\)/);assert.match(html,/Save All Photos \(2\)/);assert.match(html,/Hanya foto warna Navy; tidak termasuk warna lain/);assert.match(html,/Hanya foto warna Cream; tidak termasuk warna lain/);assert.doesNotMatch(html,/Save All Photos \(8\)/);
});


test('card export lazily resolves the full gallery once and preserves multi-photo order',async()=>{
 let loads=0,downloads=0;const states=[];
 const session=m.createPhotoExportSession(s=>states.push(s),async()=>{downloads++;return response()});
 assert.equal(loads,0);assert.equal(downloads,0);
 await session.prepare([],'Card',adapter,async signal=>{loads++;assert.equal(signal.aborted,false);return keys.slice(0,3)});
 assert.equal(loads,1);assert.equal(downloads,3);assert.equal(states.at(-1).total,3);assert.equal(states.at(-1).phase,'ready');
 await session.share(adapter);assert.equal(loads,1);assert.equal(downloads,3);session.reset(false);
});
test('card gallery metadata is not loaded on unsupported devices and an empty gallery is explicit',async()=>{
 let loads=0;const states=[],session=m.createPhotoExportSession(s=>states.push(s),async()=>response());
 await session.prepare([],'Card',{},async()=>{loads++;return keys.slice(0,2)});assert.equal(loads,0);assert.equal(states.at(-1).phase,'unsupported');
 await session.prepare([],'Card',adapter,async()=>[]);assert.equal(states.at(-1).phase,'error');assert.match(states.at(-1).message,/Belum ada foto/);session.reset(false);
});
test('switching cards while gallery metadata loads aborts the old load and cannot download stale photos',async()=>{
 let finish,oldSignal,downloads=0;const states=[],session=m.createPhotoExportSession(s=>states.push(s),async()=>{downloads++;return response()});
 const pending=session.prepare([],'Navy',adapter,signal=>{oldSignal=signal;return new Promise(resolve=>finish=resolve)});
 session.reset();assert.equal(oldSignal.aborted,true);finish(keys.slice(0,2));await pending;
 assert.equal(downloads,0);assert.equal(states.at(-1).phase,'idle');session.reset(false);
});
