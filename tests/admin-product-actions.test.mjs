import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
await mkdir('.test-runtime',{recursive:true});
const dir=await mkdtemp(path.resolve('.test-runtime/elite-card-actions-'));
const out=await build({stdin:{contents:"export {AdminProductActions} from './components/admin-product-actions';export * from './modules/catalog/admin-photo-selection';export {instagramCaption} from './modules/catalog/instagram-caption';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',loader:{'.css':'empty'},write:false});
const file=path.join(dir,'actions.mjs');await writeFile(file,out.outputFiles[0].contents);const m=await import(pathToFileURL(file));test.after(()=>rm(dir,{recursive:true,force:true}));
const key=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const product={id:'card',version:1,productCode:'EV-1234ABCD',name:'Fixture Shirt',brand:'Uniqlo',status:'published',price:200000,condition:null,defects:null,photoKey:key(0),photoKeys:[key(0),key(1)],groups:[{id:'g',qty:1,fits:['M'],lengthCm:70,widthCm:55,price:null}]};
test('card exposes posting controls without edit navigation or gallery downloads; price defaults off',()=>{
 const html=renderToStaticMarkup(React.createElement(m.AdminProductActions,{product}));
 assert.match(html,/Copy IG Caption/);assert.match(html,/Save All Photos/);assert.match(html,/Tampilkan Harga di Caption/);assert.doesNotMatch(html,/checked=""|<img|<a |Warna untuk/);assert.match(html,/type="button"/);
});
test('multicolor selection defaults to a stocked active color and displays alternatives without mixing galleries',()=>{
 const multi={...product,defaultColorVariantId:'sold',colorVariants:[{id:'sold',name:'Beige',active:true,photoKey:key(2),photoKeys:[key(2)]},{id:'navy',name:'Navy',active:true,photoKey:key(3),photoKeys:[key(3),key(4)]},{id:'hidden',name:'Hidden',active:false,photoKey:key(5),photoKeys:[key(5)]}],groups:[{...product.groups[0],colorVariantId:'sold',qty:0},{...product.groups[0],id:'n',colorVariantId:'navy'}]};
 const before=structuredClone(multi),html=renderToStaticMarkup(React.createElement(m.AdminProductActions,{product:multi}));
 assert.match(html,/Warna untuk caption/);assert.match(html,/value="navy" selected/);assert.match(html,/Hanya foto warna Navy/);assert.match(html,/stok tidak tersedia/);assert.match(html,/nonaktif/);
 assert.deepEqual(m.adminPhotoSelection(multi,'navy').photoKeys,[key(3),key(4)]);assert.throws(()=>m.adminPhotoSelection(multi,null),/Pilih warna/);assert.throws(()=>m.adminPhotoSelection(multi,'missing'),/Pilih warna/);assert.deepEqual(multi,before);
});
test('card photo loader requests no history, uses private same-origin reads and rejects stale identity/version/color',async()=>{
 let calls=0;const fetcher=async(url,init)=>{calls++;assert.match(url,/view=photos/);assert.doesNotMatch(url,/history/);assert.equal(init.cache,'no-store');assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');return Response.json({id:'card',version:1,colorId:null,photoKeys:[key(0),key(1)]})};
 assert.equal(calls,0);assert.deepEqual(await m.loadAdminPhotoKeys('card',1,null,new AbortController().signal,fetcher),[key(0),key(1)]);assert.equal(calls,1);
 for(const changes of [{id:'wrong'},{version:2},{colorId:'wrong'}])await assert.rejects(m.loadAdminPhotoKeys('card',1,null,new AbortController().signal,async()=>Response.json({id:'card',version:1,colorId:null,photoKeys:[key(0)],...changes})),/Data barang berubah/);
 for(const status of [401,403])await assert.rejects(m.loadAdminPhotoKeys('card',1,null,new AbortController().signal,async()=>new Response('',{status})),/Sesi admin/);
});
test('cancelling the card aborts its in-flight metadata read',async()=>{
 const controller=new AbortController();let requestSignal;
 const pending=m.loadAdminPhotoKeys('card',1,null,controller.signal,async(url,init)=>{requestSignal=init.signal;return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true}))});
 controller.abort();await assert.rejects(pending);assert.equal(requestSignal.aborted,true);
});

test('scheduled stock cards keep Copy IG Caption and its price option enabled; dirty data stays blocked',()=>{
 const scheduled={...product,productCode:'E303',orderableAt:'2099-01-01T00:00:00Z'};
 const html=renderToStaticMarkup(React.createElement(m.AdminProductActions,{product:scheduled}));
 assert.match(html,/<button[^>]*>Copy IG Caption<\/button>/);
 assert.doesNotMatch(html,/<button[^>]*disabled[^>]*>Copy IG Caption<\/button>/);
 assert.doesNotMatch(html,/<input[^>]*disabled[^>]*type="checkbox"|<input[^>]*type="checkbox"[^>]*disabled/);
 assert.match(m.instagramCaption(scheduled,{showPrice:true}),/Price: Rp200\.000/);
 const blocked=renderToStaticMarkup(React.createElement(m.AdminProductActions,{product:scheduled,disabled:true}));
 assert.match(blocked,/<button[^>]*disabled[^>]*>Copy IG Caption<\/button>/);
 assert.match(blocked,/Simpan perubahan/);
});
