import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:"export * from './modules/order/shipping-request';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const m=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const waitForAbort=(_url,init)=>new Promise((resolve,reject)=>{if(init.signal.aborted)reject(new DOMException('Aborted','AbortError'));else init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});
test('a hanging shipping read becomes a recoverable timeout without retrying a mutation',async()=>{
 let calls=0;await assert.rejects(m.requestShipping({action:'rates',destinationId:123},undefined,(url,init)=>{calls++;assert.equal(url,'/api/shipping');return waitForAbort(url,init)},5),error=>error instanceof m.ShippingTimeoutError&&/Isian Anda tetap tersimpan/.test(error.message));assert.equal(calls,1);
});
test('changing destination cancels the obsolete request without reporting a timeout',async()=>{
 const abort=new AbortController();const pending=m.requestShipping({action:'search',query:'SIMULASI'},abort.signal,waitForAbort,1000);abort.abort();await assert.rejects(pending,error=>error.name==='AbortError');
});
test('successful and rejected shipping replies preserve safe response feedback',async()=>{
 const quote={quotes:[{id:'SIMULATION'}]};assert.deepEqual(await m.requestShipping({action:'rates'},undefined,async()=>Response.json(quote),100),quote);
 await assert.rejects(m.requestShipping({action:'rates'},undefined,async()=>Response.json({error:'Tarif belum tersedia.'},{status:503}),100),/Tarif belum tersedia/);
 await assert.rejects(m.requestShipping({action:'rates'},undefined,async()=>{throw Error('Failed to fetch')},100),/Isian Anda tetap ada/);
});
