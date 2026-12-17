import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

await mkdir('.test-runtime/tests',{recursive:true});
const output=path.resolve('.test-runtime/tests/photo-latency.mjs');
await build({stdin:{contents:`export {createPhotoPreviewCache} from './modules/catalog/photo-preview';export {storage} from './lib/storage';export {configure,calls} from '@vercel/blob';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',outfile:output,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}));
 b.onResolve({filter:/^@vercel\/blob$/},()=>({path:'fixture',namespace:'blob'}));
 b.onLoad({filter:/.*/,namespace:'blob'},()=>({loader:'js',contents:`export const calls=[];let mode='headers';export function configure(value){mode=value;calls.length=0}export class BlobNotFoundError extends Error{};export async function get(key,options){calls.push({key,options});if(mode==='headers')return await new Promise((_,reject)=>options.abortSignal.addEventListener('abort',()=>reject(options.abortSignal.reason),{once:true}));return {blob:{size:3,contentType:'image/jpeg'},stream:new ReadableStream({start(controller){options.abortSignal.addEventListener('abort',()=>controller.error(options.abortSignal.reason),{once:true})}})}}export function put(){throw Error('No production writes permitted')}export const head=put,del=put;`}));
}}]});
const m=await import(pathToFileURL(output));
after(async()=>{await rm(output,{force:true})});
const image={body:new Uint8Array([1,2,3]),contentType:'image/jpeg'};
const render=async input=>input;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const gate=()=>{let release;const promise=new Promise(resolve=>release=resolve);return {promise,release}};
const unavailable=error=>error.status===503;

test('two stalled source reads abort and release both slots for a healthy queued photo',async()=>{
 const aborted=[],reads=[];
 const preview=m.createPhotoPreviewCache(async(key,signal)=>{reads.push(key);if(key==='healthy')return image;return new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted.push(key);reject(signal.reason)},{once:true}))},{readTimeout:30,queueTimeout:1000,render});
 const first=assert.rejects(preview('stalled-a','cardSmall'),unavailable),second=assert.rejects(preview('stalled-b','cardSmall'),unavailable),healthy=preview('healthy','cardSmall');
 await Promise.all([first,second]);assert.equal(await healthy,image);assert.equal(aborted.length,2);assert.deepEqual(reads,['stalled-a','stalled-b','healthy']);
});

test('an uncooperative late source cannot cache stale success after its timeout',async()=>{
 let reads=0;
 const preview=m.createPhotoPreviewCache(async()=>{reads++;if(reads===1)await delay(60);return image},{readTimeout:15,render});
 await assert.rejects(preview('late','thumb'),unavailable);await delay(70);
 assert.equal(await preview('late','thumb'),image);assert.equal(reads,2);
});

test('adjacent variants share one bounded source read and recover on the next request',async()=>{
 let reads=0,healthy=false;
 const preview=m.createPhotoPreviewCache(async(_,signal)=>{reads++;if(healthy)return image;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))},{readTimeout:20,render});
 await Promise.all([assert.rejects(preview('same','thumb'),unavailable),assert.rejects(preview('same','cardSmall'),unavailable)]);assert.equal(reads,1);
 healthy=true;assert.equal(await preview('same','thumb'),image);assert.equal(await preview('same','cardSmall'),image);assert.equal(reads,2);
});

test('an expired/full queue never starts removed work and keeps rendering concurrency at two',async()=>{
 const hold=gate(),reads=[],started=[];
 const preview=m.createPhotoPreviewCache(async key=>{reads.push(key);return image},{queueTimeout:20,queueLimit:2,render:async(input,size)=>{started.push(size);await hold.promise;return input}});
 const active=[preview('a','thumb'),preview('b','thumb')];
 await delay(0);
 const expired=[assert.rejects(preview('c','thumb'),unavailable),assert.rejects(preview('d','thumb'),unavailable)];
 await assert.rejects(preview('e','thumb'),unavailable);await Promise.all(expired);hold.release();await Promise.all(active);
 assert.deepEqual(reads,['a','b']);assert.equal(started.length,2);assert.equal(await preview('healthy','cardSmall'),image);
});

for(const phase of ['headers','body'])test(`Blob cancellation covers stalled ${phase} while keeping auth/cache options private`,async()=>{
 const previous={token:process.env.BLOB_READ_WRITE_TOKEN,store:process.env.BLOB_STORE_ID};
 process.env.BLOB_READ_WRITE_TOKEN='SIMULATED_PRIVATE_TOKEN';process.env.BLOB_STORE_ID='SIMULATED_STORE';m.configure(phase);
 try{
  for(const useCache of [true,false]){
   const preview=m.createPhotoPreviewCache(async(key,signal)=>{const object=await m.storage.get(key,{useCache,abortSignal:signal});return {body:new Uint8Array(await object.arrayBuffer()),contentType:'image/jpeg'}},{readTimeout:20,render});
   await assert.rejects(preview('fixture-'+useCache,'thumb'),unavailable);
   const call=m.calls.at(-1);assert.equal(call.options.abortSignal.aborted,true);assert.equal(call.options.access,'private');assert.equal(call.options.useCache,useCache);
  }
 }finally{for(const [key,value]of [['BLOB_READ_WRITE_TOKEN',previous.token],['BLOB_STORE_ID',previous.store]])if(value===undefined)delete process.env[key];else process.env[key]=value}
});
