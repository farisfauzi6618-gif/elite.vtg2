import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const file=new URL('../.test-runtime/tests/malaysia-recovery.mjs',import.meta.url);
await mkdir(new URL('./',file),{recursive:true});
await build({stdin:{contents:`export * from './modules/order/reward-request';export * from './modules/order/shipping-request';export * from './modules/order/malaysia-checkout-status';export {MalaysiaCheckoutNotice} from './components/malaysia-checkout-notice';export {LanguageProvider} from './components/i18n';`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',packages:'external',outfile:fileURLToPath(file)});
const m=await import(file);after(()=>rm(file,{force:true}));
const aborter=()=>new AbortController();
const quote={country:'MY',amount:79776,grams:1000,id:'SIMULATED_QUOTE'},reply=()=>Response.json({quotes:[quote]});
const hanging=(_url,init)=>new Promise((resolve,reject)=>{if(init.signal.aborted)return reject(new DOMException('Aborted','AbortError'));init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});
const valid={reserve:false,quantity:1,configLoaded:true,available:true,qris:true,ready:true,preparing:false,waitExpired:false,quoting:false,slow:false,shippingError:'',quote:true,expired:false,rewardPending:false,rewardError:''};
test('Malaysia reward deadline covers a stalled request and does not invent a reward or retry',async()=>{let calls=0;await assert.rejects(m.requestRewardQuote('{"context":"checkout"}',aborter().signal,8,(url,init)=>{calls++;assert.equal(url,'/api/rewards/quote');return hanging(url,init)}),e=>e instanceof m.RewardTimeoutError);assert.equal(calls,1)});
test('reward body decoding also stays inside its deadline; abandoned inputs cannot return a timeout result',async()=>{
 await assert.rejects(m.requestRewardQuote('{}',aborter().signal,8,async(url,init)=>({ok:true,json:()=>hanging(url,init)})),e=>e instanceof m.RewardTimeoutError);
 const a=aborter(),pending=m.requestRewardQuote('{}',a.signal,1000,hanging);a.abort();await assert.rejects(pending,e=>e.name==='AbortError');
});
test('successful and rejected reward replies retain server pricing and explicit error feedback',async()=>{const data={subtotal:175000,discount:8750,net:166250,selected:{id:'first-purchase-5'},options:[],loggedIn:true};assert.deepEqual(await m.requestRewardQuote('{}',aborter().signal,100,async()=>Response.json(data)),data);await assert.rejects(m.requestRewardQuote('{}',aborter().signal,100,async()=>Response.json({error:'Reward berubah.'},{status:409})),/Reward berubah/)});
test('normal Malaysia flat preview does not call a courier, validate an address, or retry',async()=>{let calls=0;const data=await m.requestMalaysiaShipping({quantity:3,catalogToken:'SIMULATED'},aborter().signal,async(url,init)=>{calls++;assert.equal(url,'/api/shipping');assert.deepEqual(JSON.parse(init.body),{action:'rates',country:'MY',quantity:3,catalogToken:'SIMULATED'});return reply()});assert.equal(calls,1);assert.deepEqual(data.quotes,[quote])});
test('only a transient Malaysia tariff failure gets one retry and no order/payment request',async()=>{for(const status of [502,503,504]){let calls=0;const r=await m.requestMalaysiaShipping({quantity:1},aborter().signal,async(url)=>{assert.equal(url,'/api/shipping');return ++calls===1?Response.json({error:'Temporary'},{status}):reply()});assert.equal(calls,2);assert.equal(r.quotes[0].amount,79776)}let calls=0;await assert.rejects(m.requestMalaysiaShipping({quantity:1},aborter().signal,async()=>{calls++;throw TypeError('Failed to fetch')}),/Isian Anda tetap ada/);assert.equal(calls,2)});
test('invalid cart, parcel, rate limit and permission errors never retry automatically',async()=>{for(const status of [400,401,403,404,409,429]){let calls=0;await assert.rejects(m.requestMalaysiaShipping({quantity:4},aborter().signal,async()=>{calls++;return Response.json({error:'SIMULATED RULE'},{status})}),/SIMULATED RULE/);assert.equal(calls,1)}});
test('timeouts are bounded to two reads, and changing country cancels without starting another read',async()=>{let calls=0;await assert.rejects(m.requestMalaysiaShipping({quantity:1},aborter().signal,(...args)=>{calls++;return hanging(...args)},5),e=>e instanceof m.ShippingTimeoutError);assert.equal(calls,2);const a=aborter();calls=0;const p=m.requestMalaysiaShipping({quantity:1},a.signal,(...args)=>{calls++;return hanging(...args)},1000);a.abort();await assert.rejects(p,e=>e.name==='AbortError');assert.equal(calls,1)});
test('an empty or wrong-country preview cannot enable Malaysia checkout or fabricate a quote',async()=>{for(const quotes of [[],[{...quote,country:'ID'}],[{...quote,amount:0}]]){let calls=0;await assert.rejects(m.requestMalaysiaShipping({quantity:1},aborter().signal,async()=>{calls++;return Response.json({quotes})}),/Ongkir Malaysia belum dapat dimuat/);assert.equal(calls,2)}});
test('each blocked Malaysia state has an actionable reason while a valid checkout has none',()=>{
 assert.equal(m.malaysiaCheckoutStatus(valid),null);assert.equal(m.malaysiaCheckoutStatus({...valid,preparing:true,customerPending:true,waitExpired:true}).retry,'customer');
 for(const [changes,retry,pattern] of [[{shippingError:'Tarif belum tersedia.'},'shipping',/Tarif/],[{expired:true},'shipping',/kedaluwarsa/],[{quote:false},'shipping',/Ongkir/],[{rewardPending:true,rewardError:'Total belum dimuat.'},'reward',/Total/],[{preparing:true,waitExpired:true},'reload',/Muat ulang/],[{qris:false},'reload',/QRIS/],[{ready:false},'reload',/tidak tersedia/]]){const v=m.malaysiaCheckoutStatus({...valid,...changes});assert.equal(v.retry,retry);assert.match(v.message,pattern)}
 assert.match(m.malaysiaCheckoutStatus({...valid,quantity:4}).message,/maksimal 3/);assert.match(m.malaysiaCheckoutStatus({...valid,reserve:true}).message,/Reserve/);assert.equal(m.malaysiaCheckoutStatus({...valid,quoting:true,slow:true}).waiting,true);assert.equal(m.malaysiaCheckoutStatus({...valid,rewardPending:true}).waiting,true);
});
test('mobile notice uses a non-submit retry, accessible state and an English translation',()=>{
 const status=m.malaysiaCheckoutStatus({...valid,rewardPending:true,rewardError:new m.RewardTimeoutError().message});
 const element=createElement(m.MalaysiaCheckoutNotice,{status,onRetry:()=>{}}),html=renderToStaticMarkup(element);assert.match(html,/type="button"/);assert.match(html,/role="alert"/);assert.match(html,/id="malaysia-checkout-status"/);assert.match(html,/Coba lagi/);
 const english=renderToStaticMarkup(createElement(m.LanguageProvider,{initialLocale:'en'},element));assert.match(english,/Your payment total has not finished loading/);assert.doesNotMatch(english,/Total pembayaran belum/);
});

test('invalid reward response stays blocked with feedback rather than returning an empty total indefinitely',async()=>{for(const value of [null,{},[],{subtotal:1,discount:0,net:'1',options:[]}])await assert.rejects(m.requestRewardQuote('{}',aborter().signal,100,async()=>Response.json(value)),/Total pembayaran belum dapat diperiksa/)});
