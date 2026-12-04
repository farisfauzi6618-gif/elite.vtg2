import test,{after,beforeEach} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {mkdtemp,mkdir,rm} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';import {migrate} from '../scripts/migration-core.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-reserve-notify-'));
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+dir+'/local.db',TURSO_AUTH_TOKEN:'',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:dir+'/files',SITE_ORIGIN:'https://elite.test',AUTH_SECRET:'a'.repeat(64),CONFIG_SECRET:'b'.repeat(64),TEAM_ACCESS_SECRET:'c'.repeat(64),BLOB_READ_WRITE_TOKEN:'',BLOB_STORE_ID:''});delete process.env.VERCEL;
await mkdir('.test-runtime',{recursive:true});const output=path.resolve('.test-runtime/reserve-notify.mjs');
await build({stdin:{contents:"export {notifyReservePayment,reserveRecipientReady} from './modules/order/reserve-notify';export {reserveProductLinks,reserveProductLinkMarkup} from './modules/order/reserve-product-links';export {recipientMessage} from './modules/order/order-types';export {POST as webhook} from './app/api/telegram/webhook/route';export {getSqlClient} from './lib/database';export {storage} from './lib/storage';export {encrypt} from './modules/order/order-server';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',packages:'external',outfile:output,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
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
async function productFixture({status='published',deleted=false,color=false}={}){
 const id=crypto.randomUUID(),group=crypto.randomUUID(),variant=crypto.randomUUID(),now=new Date().toISOString();
 const variants=color?[{id:variant,name:'Navy',active:true}]:[];
 await db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,price,status,deleted_at,color_variants,created_at,updated_at,published_at) VALUES(?,?,'','Polo simulasi',200000,?,?,?,?,?,?)",args:[id,id,status,deleted?now:null,JSON.stringify(variants),now,now,now]});
 await db.execute({sql:"INSERT INTO size_groups(id,product_id,fits,qty,length_cm,width_cm,color_variant_id) VALUES(?,?,'[\"M\"]',2,66,54,?)",args:[group,id,color?variant:null]});
 return {productId:id,groupId:group,quantity:1,name:'Polo simulasi',label:(color?'Color Navy · ':'')+'Fit M · Panjang 66 cm, Lebar 54 cm',...(color?{colorVariantId:variant}:{})};
}
async function attachLines(f,lines){await db.execute({sql:'UPDATE orders SET catalog_items_json=? WHERE id=?',args:[JSON.stringify(lines),f.order]})}
const productButtons=()=>calls[0].payload.markup.inline_keyboard.flat().filter(b=>b.url);
test('initial DP and final proof contain verified public product links without sending an initial address',async()=>{
 const line=await productFixture();
 for(const options of [{},{paid:50000,amount:150000}]){
  calls.length=0;const f=await fixture(options);await attachLines(f,[line,line]);
  assert.equal(await m.notifyReservePayment(f.payment),true);
  assert.equal(calls[0].method,'sendDocument');assert.equal(calls[0].payload.markup.inline_keyboard[0][0].callback_data,'reservepay:'+f.payment);
  assert.deepEqual(productButtons(),[{text:'Lihat produk · Polo simulasi',url:'https://elitevtg.com/produk/'+line.productId}]);
  assert.equal(calls.filter(c=>c.method==='sendMessage').length,options.paid?1:0);
 }
});
test('links isolate active colors, support legacy group labels and exclude private or ambiguous products',async()=>{
 const color=await productFixture({color:true}),draft=await productFixture({status:'draft'}),trashed=await productFixture({deleted:true});
 const urls=async lines=>(await m.reserveProductLinks({catalog_items_json:JSON.stringify(lines)})).map(b=>b.url);
 assert.deepEqual(await urls([color,draft,trashed]),['https://elitevtg.com/produk/'+color.productId+'?color='+color.colorVariantId]);
 const {colorVariantId,...legacy}=color;
 assert.deepEqual(await urls([legacy]),['https://elitevtg.com/produk/'+color.productId+'?color='+colorVariantId]);
 assert.deepEqual(await urls([{...legacy,label:'Color Cream · Fit L'}]),[]);
 assert.deepEqual(await urls([{...color,colorVariantId:'removed'}]),[]);
 await db.execute({sql:'UPDATE products SET color_variants=? WHERE id=?',args:[JSON.stringify([{id:colorVariantId,name:'Navy',active:false}]),color.productId]});
 assert.deepEqual(await urls([color]),[]);
});
test('missing or failing metadata cannot block proof delivery and no per-item lookup is required',async()=>{
 const line=await productFixture(),adapter=m.getSqlClient(),f=await fixture();await attachLines(f,[line]);
 const execute=adapter.execute;let reads=0;
 adapter.execute=function(query){const sql=typeof query==='string'?query:query.sql;if(sql.startsWith('SELECT p.id,p.name,')){reads++;throw Error('SIMULATED_METADATA_FAILURE')}return execute.call(this,query)};
 try{assert.equal(await m.notifyReservePayment(f.payment),true);assert.equal(reads,1);assert.equal(calls[0].method,'sendDocument');assert.deepEqual(productButtons(),[])}finally{adapter.execute=execute}
 assert.deepEqual(await m.reserveProductLinks({catalog_items_json:'invalid'}),[]);
 assert.deepEqual(await m.reserveProductLinks({catalog_items_json:JSON.stringify([{productId:'../private'},{productId:null},null])}),[]);
});
test('long product labels preserve Unicode boundaries and link count is capped at twenty',async()=>{
 const line=await productFixture();const links=await m.reserveProductLinks({catalog_items_json:JSON.stringify([{...line,name:'🧶'.repeat(100)+'<&>\nAddress'}])});
 assert.equal(links.length,1);assert.equal(Array.from(links[0].text).length,64);assert.doesNotMatch(links[0].text,/[\r\n]|[\uD800-\uDBFF]$/);
 const keyboard=Array.from({length:30},(_,i)=>[{text:'Product '+i,url:'https://elitevtg.com/produk/p'+i}]);
 assert.equal(m.reserveProductLinkMarkup({inline_keyboard:keyboard}).inline_keyboard.length,20);
});
test('confirmation markup keeps product URLs only and never preserves another callback, token or foreign URL',()=>{
 const valid='https://elitevtg.com/produk/abc?color=navy';
 const bad=['https://evil.test/produk/x','https://elitevtg.com.evil.test/produk/x','https://elitevtg.com/admin/order','http://elitevtg.com/produk/x','https://user@elitevtg.com/produk/x','https://elitevtg.com/produk/x#secret','https://elitevtg.com/produk/x?token=secret','https://elitevtg.com/produk/x?color=n&color=b'];
 const markup={inline_keyboard:[[{text:'Confirm',callback_data:'reservepay:x'}],[{text:'Lihat produk',url:valid}],[{text:'Lihat produk',url:valid}],...bad.map(url=>[{text:'Unsafe',url}])]};
 assert.deepEqual(m.reserveProductLinkMarkup(markup),{inline_keyboard:[[{text:'Lihat produk',url:valid}]]});
 for(const value of [null,{},'invalid',{inline_keyboard:[null,{}]}])assert.deepEqual(m.reserveProductLinkMarkup(value),{inline_keyboard:[]});
});
test('address-only copy remains available when full recipient detail exceeds Telegram button limit; long addresses stay intact',async()=>{
 const f=await fixture(),o=await orderRow(f.order);
 const short=m.recipientMessage(o,{copyAddress:true}),buttons=short.reply_markup.inline_keyboard.flat();
 assert.ok(buttons.some(b=>b.text==='Salin detail penerima'));assert.equal(buttons.find(b=>b.text==='Salin alamat').copy_text.text,o.address+'\nKode pos: '+o.postcode);
 const medium=m.recipientMessage({...o,name:'Pelanggan '.repeat(12),address:'Alamat '.repeat(20)},{copyAddress:true});
 assert.ok(medium.text.length>256);assert.deepEqual(medium.reply_markup.inline_keyboard.flat().map(b=>b.text),['Salin alamat']);
 const address='Alamat lengkap 🏠 '.repeat(35),long=m.recipientMessage({...o,address},{copyAddress:true});assert.ok(long.text.includes(address));assert.equal(long.entities[0].length,long.text.length);assert.equal(long.reply_markup,undefined);
 for(const msg of [short,medium,long])for(const row of msg.reply_markup?.inline_keyboard??[])for(const b of row)assert.ok(b.copy_text.text.length<=256);
});
test('real Telegram Reserve callback confirms once and retains verified product buttons afterward',async()=>{
 const line=await productFixture(),f=await fixture({delivery:'123456'});await attachLines(f,[line]);
 await db.execute({sql:'UPDATE settings SET chat_id=?,webhook_active=1,webhook_cipher=? WHERE id=1',args:['123456',await m.encrypt('LOCAL_WEBHOOK_SECRET')]});
 try{
  assert.equal(await m.notifyReservePayment(f.payment),true);const markup=calls[0].payload.markup;
  const payment=(await db.execute({sql:'SELECT * FROM reserve_payments WHERE id=?',args:[f.payment]})).rows[0];
  const request=()=>new Request('https://elite.test/api/telegram/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-telegram-bot-api-secret-token':'LOCAL_WEBHOOK_SECRET'},body:JSON.stringify({update_id:123456,callback_query:{id:'LOCAL_CALLBACK',from:{id:123456},data:'reservepay:'+f.payment,message:{message_id:Number(payment.message_id),chat:{id:123456,type:'private'},reply_markup:markup}}})});
  calls.length=0;assert.equal((await m.webhook(request())).status,200);
  const edited=calls.find(c=>c.method==='editMessageReplyMarkup');assert.deepEqual(edited.payload.reply_markup,{inline_keyboard:[[{text:'Lihat produk · Polo simulasi',url:'https://elitevtg.com/produk/'+line.productId}]]});
  const after=await orderRow(f.order);assert.equal(after.reservation_status,'RESERVED');
  assert.equal((await db.execute({sql:'SELECT state FROM reserve_payments WHERE id=?',args:[f.payment]})).rows[0].state,'confirmed');
  const count=calls.length;assert.equal((await m.webhook(request())).status,200);assert.equal(calls.length,count);
 }finally{await db.execute("UPDATE settings SET chat_id='LOCAL_CHAT',webhook_active=0,webhook_cipher=NULL WHERE id=1")}
});
