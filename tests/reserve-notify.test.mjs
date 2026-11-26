import test,{after,beforeEach} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';import {migrate} from '../scripts/migration-core.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-reserve-notify-'));
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+dir+'/local.db',TURSO_AUTH_TOKEN:'',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:dir+'/files',SITE_ORIGIN:'https://elite.test',AUTH_SECRET:'a'.repeat(64),CONFIG_SECRET:'b'.repeat(64),TEAM_ACCESS_SECRET:'c'.repeat(64),BLOB_READ_WRITE_TOKEN:'',BLOB_STORE_ID:''});delete process.env.VERCEL;
await mkdir('.test-runtime',{recursive:true});const output=path.resolve('.test-runtime/reserve-notify.mjs');
await build({stdin:{contents:"export {notifyReservePayment,reserveRecipientReady} from './modules/order/reserve-notify';export {getSqlClient} from './lib/database';export {storage} from './lib/storage';export {encrypt} from './modules/order/order-server';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',packages:'external',outfile:output,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
const m=await import(pathToFileURL(output)),db=m.getSqlClient();await migrate(db,new URL('../migrations/',import.meta.url));
await db.execute({sql:'INSERT INTO settings(id,bot_cipher,chat_id) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET bot_cipher=excluded.bot_cipher,chat_id=excluded.chat_id',args:[await m.encrypt('LOCAL_FAKE_BOT'),'LOCAL_CHAT']});await m.storage.put('proof/local-reserve',new Uint8Array([255,216,255,1]),{httpMetadata:{contentType:'image/jpeg'}});
const calls=[];let failRecipient=false;const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{assert.ok(String(url).startsWith('https://api.telegram.org/botLOCAL_FAKE_BOT/'),'unexpected network request');const method=String(url).split('/').at(-1),payload=options.body instanceof FormData?{caption:options.body.get('caption'),markup:JSON.parse(options.body.get('reply_markup'))}:JSON.parse(options.body);calls.push({method,payload});if(method==='sendMessage'&&failRecipient)throw Error('SIMULATED_RECIPIENT_OUTAGE');return Response.json({ok:true,result:{message_id:100+calls.length}})};
beforeEach(()=>{calls.length=0;failRecipient=false});
after(async()=>{globalThis.fetch=originalFetch;db.close();await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});await rm(output,{force:true});});
async function fixture({total=200000,paid=0,amount=50000,status=paid?'PARTIALLY_PAID':'AWAITING_DEPOSIT',recipient=null,delivery='LOCAL_CHAT',paymentMethod='bca_transfer'}={}){
 const order='EV-261127-'+crypto.randomUUID().slice(0,8).toUpperCase(),payment=crypto.randomUUID(),now=Date.now();
 await db.execute({sql:"INSERT INTO orders(id,session_hash,created_at,name,phone,address,postcode,item,total,item_amount,shipping_amount,quantity,order_type,reservation_status,reserve_policy_version,deposit_minimum,status,recipient_message,reservation_deadline) VALUES(?,'LOCAL',?,'SIMULASI PEMBELI','080000000001','ALAMAT RAHASIA SIMULASI 77','12345','Polo simulasi',?,?,0,1,'reserve',?,2,50000,'submitted',?,?)",args:[order,now,total,total,status,recipient,now+86400000]});
 if(paid)await db.execute({sql:"INSERT INTO reserve_payments(id,order_id,amount,payment_method,state,created_at,confirmed_at,source) VALUES(?,?,?,'bca_transfer','confirmed',?,?,'customer')",args:[crypto.randomUUID(),order,paid,now-1000,now-500]});
 await db.execute({sql:"INSERT INTO reserve_payments(id,order_id,amount,payment_method,state,created_at,submitted_at,proof_key,proof_mime,delivery_chat) VALUES(?,?,?,?,'submitted',?,?,'proof/local-reserve','image/jpeg',?)",args:[payment,order,amount,paymentMethod,now,now,delivery]});return {order,payment};
}
const orderRow=async id=>(await db.execute({sql:'SELECT * FROM orders WHERE id=?',args:[id]})).rows[0];
test('initial DP keeps buyer/contact, proof and confirmation button, without recipient address or postcode',async()=>{
 const f=await fixture();assert.equal(await m.notifyReservePayment(f.payment),true);assert.deepEqual(calls.map(c=>c.method),['sendDocument']);
 const caption=calls[0].payload.caption;assert.match(caption,/Pembeli: SIMULASI PEMBELI/);assert.match(caption,/No. HP: 080000000001/);assert.doesNotMatch(caption,/ALAMAT RAHASIA|12345/);assert.equal(calls[0].payload.markup.inline_keyboard[0][0].callback_data,'reservepay:'+f.payment);assert.equal((await orderRow(f.order)).recipient_message,null);
 assert.equal(await m.notifyReservePayment(f.payment),false);assert.equal(calls.length,1);
});
test('partial instalment and extension top-up never send an address, including when verified paid total is above 50%',async()=>{
 for(const f of [await fixture({paid:50000,amount:50000}),await fixture({paid:120000,amount:10000})]){calls.length=0;assert.equal(await m.notifyReservePayment(f.payment),true);assert.deepEqual(calls.map(c=>c.method),['sendDocument']);assert.equal((await orderRow(f.order)).recipient_message,null);}
});
test('proof covering the entire remaining invoice sends one copyable recipient message, without marking payment confirmed',async()=>{
 const f=await fixture({paid:50000,amount:150000}),before=await orderRow(f.order);assert.equal(await m.notifyReservePayment(f.payment),true);assert.deepEqual(calls.map(c=>c.method),['sendDocument','sendMessage']);
 const message=calls[1].payload;assert.match(message.text,/ALAMAT RAHASIA SIMULASI 77/);assert.match(message.text,/12345/);assert.equal(message.chat_id,'LOCAL_CHAT');assert.equal(message.entities[0].type,'pre');assert.equal(message.entities[0].length,message.text.length);assert.ok(message.reply_markup.inline_keyboard[0][0].copy_text.text.includes('ALAMAT RAHASIA'));
 const after=await orderRow(f.order);assert.ok(after.recipient_message);for(const key of ['status','reservation_status','payment_state','total','address','phone','confirmed_at'])assert.equal(after[key],before[key],key);
 assert.equal(await m.notifyReservePayment(f.payment),false);assert.equal(calls.length,2);
});
test('paying the full amount initially qualifies, while paying only the goods excludes remaining shipping/protection',async()=>{
 const full=await fixture({amount:200000});assert.equal(await m.notifyReservePayment(full.payment),true);assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
 calls.length=0;const incomplete=await fixture({total:210800,amount:200000});assert.equal(await m.notifyReservePayment(incomplete.payment),true);assert.equal(calls.filter(c=>c.method==='sendMessage').length,0);
 calls.length=0;const final=await fixture({total:210800,paid:200000,amount:10800,paymentMethod:'qris_dana'});assert.equal(await m.notifyReservePayment(final.payment),true);assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
});
test('recipient failure can retry without resending the proof, and an existing recipient marker is respected',async()=>{
 const f=await fixture({paid:50000,amount:150000});failRecipient=true;assert.equal(await m.notifyReservePayment(f.payment),false);let p=(await db.execute({sql:'SELECT * FROM reserve_payments WHERE id=?',args:[f.payment]})).rows[0];assert.equal(p.notify_status,'failed');assert.ok(p.message_id);assert.equal((await orderRow(f.order)).recipient_message,null);
 failRecipient=false;assert.equal(await m.notifyReservePayment(f.payment),true);assert.equal(calls.filter(c=>c.method==='sendDocument').length,1);assert.equal(calls.filter(c=>c.method==='sendMessage').length,2);assert.ok((await orderRow(f.order)).recipient_message);
 calls.length=0;const old=await fixture({paid:50000,amount:150000,recipient:'LEGACY_ALREADY_SENT'});assert.equal(await m.notifyReservePayment(old.payment),true);assert.deepEqual(calls.map(c=>c.method),['sendDocument']);assert.equal((await orderRow(old.order)).recipient_message,'LEGACY_ALREADY_SENT');
});
test('a changed destination chat cannot receive proof or address',async()=>{const f=await fixture({paid:50000,amount:150000,delivery:'OTHER_CHAT'});assert.equal(await m.notifyReservePayment(f.payment),false);assert.equal(calls.length,0);});
test('classification cannot double-count a just-confirmed deposit or expose address for rejected/expired payments',()=>{
 const summary={status:'PARTIALLY_PAID',remaining:100000,payments:[{id:'x',amount:100000,state:'confirmed'}]};assert.equal(m.reserveRecipientReady(summary,'x'),false);
 assert.equal(m.reserveRecipientReady({...summary,status:'PAID',remaining:0},'x'),true);
 for(const state of ['rejected','awaiting_proof'])assert.equal(m.reserveRecipientReady({...summary,payments:[{id:'x',amount:100000,state}]},'x'),false);
 assert.equal(m.reserveRecipientReady({...summary,status:'EXPIRED',payments:[{id:'x',amount:100000,state:'submitted'}]},'x'),false);assert.equal(m.reserveRecipientReady(summary,'missing'),false);
});
