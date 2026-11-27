import test,{after} from 'node:test';import assert from 'node:assert/strict';import sharp from 'sharp';import {build} from 'esbuild';import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';import {migrate} from '../scripts/migration-core.mjs';import {hashPassword} from '../lib/auth/password.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'elite-photo-export-'));
Object.assign(process.env,{TURSO_DATABASE_URL:'file:'+path.join(dir,'photo.db'),TURSO_AUTH_TOKEN:'',ADMIN_EMAIL:'owner@elite.test',ADMIN_PASSWORD_HASH:await hashPassword('LOCAL_PHOTO_EXPORT_PASSWORD'),AUTH_SECRET:'a'.repeat(64),CONFIG_SECRET:'b'.repeat(64),TEAM_ACCESS_SECRET:'c'.repeat(64),SITE_ORIGIN:'https://elite.test',STORAGE_DRIVER:'local',LOCAL_STORAGE_PATH:path.join(dir,'files'),BLOB_READ_WRITE_TOKEN:'',BLOB_STORE_ID:''});delete process.env.VERCEL;
await mkdir('.test-runtime',{recursive:true});const output=path.resolve('.test-runtime/admin-photo-export-server.mjs');
await build({stdin:{contents:"export {GET as catalog} from './app/api/admin/katalog/route';export {GET as photo} from './app/api/photos/[key]/route';export {getSqlClient} from './lib/database';export {storage} from './lib/storage';export {loginOwner,ownerCookie} from './lib/auth/owner';export {startTeamSession,hashTeam,sessionCookie} from './modules/catalog/team-access';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',packages:'external',outfile:output,banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},plugins:[{name:'next',setup(b){b.onResolve({filter:/^next\/(headers|navigation)$/},a=>({path:a.path+'.js',external:true}))}}]});
const m=await import(pathToFileURL(output)),db=m.getSqlClient();await migrate(db,new URL('../migrations/',import.meta.url));
const origin='https://elite.test',loginRequest=new Request(origin,{headers:{Origin:origin}}),token=await m.loginOwner(loginRequest,{email:'owner@elite.test',password:'LOCAL_PHOTO_EXPORT_PASSWORD'}),cookie=m.ownerCookie(loginRequest,token).split(';')[0];
const call=(key,{suffix='?export=ios',auth=cookie,headers={}}={})=>m.photo(new Request(origin+'/api/photos/'+key+suffix,{headers:{Cookie:auth,...headers}}),{params:Promise.resolve({key})});
async function seed(format,extra={}){const key=crypto.randomUUID(),bytes=await sharp({create:{width:1440,height:1920,channels:3,background:'#28516a'}})[format](extra).toBuffer();await m.storage.put(key,bytes,{httpMetadata:{contentType:'image/'+(format==='jpeg'?'jpeg':format)}});await db.execute({sql:'INSERT INTO photos(key,content_type,size,source,created_at) VALUES(?,?,?,?,?)',args:[key,'image/'+format,bytes.length,'admin_upload','2026-11-26']});return {key,bytes};}
after(async()=>{db.close();assert.ok(path.basename(dir).startsWith('elite-photo-export-'));await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});await rm(output,{force:true});});
test('export always requires catalog admin even for published images and cannot use public/conditional cache to bypass auth',async()=>{
 const {key}=await seed('jpeg');await db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,photo_key,status,created_at,updated_at) VALUES(?,?,'','Local export',?,'published','2026-11-26','2026-11-26')",args:[key,key,key]});
 for(const headers of [{},{'If-None-Match':'*'},{'X-Published-Photo':'true'}])assert.equal((await call(key,{auth:'',headers})).status,401);
 const original=await call(key,{auth:'',suffix:''});assert.equal(original.status,200);assert.match(original.headers.get('cache-control'),/max-age=86400/);
 assert.equal((await call(key,{suffix:'?export=ios&size=thumb'})).status,400);assert.equal((await call(key,{suffix:'?export=zip'})).status,400);
});
test('JPEG and PNG remain original bytes, full resolution and private; WebP export becomes high quality JPEG without cropping or source mutation',async()=>{
 for(const format of ['jpeg','png','webp']){
  const {key,bytes}=await seed(format),r=await call(key);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('etag'),null);assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin');assert.equal(r.headers.get('content-type'),format==='png'?'image/png':'image/jpeg');
  const exported=Buffer.from(await r.arrayBuffer()),meta=await sharp(exported).metadata();assert.equal(meta.width,1440);assert.equal(meta.height,1920);assert.equal(Number(r.headers.get('content-length')),exported.length);await sharp(exported).raw().toBuffer();
  if(format!=='webp')assert.deepEqual(exported,bytes);else assert.equal(meta.format,'jpeg');
  assert.deepEqual(Buffer.from(await (await m.storage.get(key)).arrayBuffer()),bytes);
 }
});
test('a valid catalogue team session can export; revocation removes access immediately',async()=>{
 const id=crypto.randomUUID(),secret='f'.repeat(64),{key}=await seed('jpeg');await db.execute({sql:'INSERT INTO team_access(id,slot,name,token_hash,token_cipher,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',args:[id,1,'LOCAL TEAM',await m.hashTeam(secret),'LOCAL_TEST',Date.now(),Date.now()+3600000]});
 const session=await m.startTeamSession(secret),auth=m.sessionCookie(loginRequest,session.session,session.expires).split(';')[0];assert.equal((await call(key,{auth})).status,200);
 await db.execute({sql:'UPDATE team_access SET active=0 WHERE id=?',args:[id]});assert.equal((await call(key,{auth})).status,401);
});
test('missing photos, non-photo private objects, invalid bytes and excessive source size produce bounded readable errors',async()=>{
 assert.equal((await call(crypto.randomUUID())).status,404);const foreign=crypto.randomUUID();await m.storage.put(foreign,new Uint8Array([1,2,3]),{httpMetadata:{contentType:'image/png'}});assert.equal((await call(foreign)).status,404);
 const broken=await seed('jpeg');await m.storage.put(broken.key,new Uint8Array([255,216,255,1]),{httpMetadata:{contentType:'image/jpeg'}});assert.equal((await call(broken.key)).status,422);
 const big=await seed('jpeg');await m.storage.put(big.key,new Uint8Array(8*1024*1024+1),{httpMetadata:{contentType:'image/jpeg'}});assert.equal((await call(big.key)).status,413);
 assert.equal((await call('proof/private')).status,404);assert.equal((await call('qris/private')).status,404);
});


test('card gallery endpoint stays admin-only, returns all photos in one selected color, and keeps list responses lightweight',async()=>{
 const id=crypto.randomUUID(),a=await seed('jpeg'),b=await seed('png'),c=await seed('jpeg');
 const colors=[{id:'navy',name:'Navy',active:true,photoKey:b.key,photoKeys:[b.key,c.key]},{id:'cream',name:'Cream',active:true,photoKey:a.key,photoKeys:[a.key]}];
 await db.execute({sql:"INSERT INTO products(id,shortcode,instagram_url,name,photo_key,photo_keys,color_variants,status,created_at,updated_at) VALUES(?,?,'','Card fixture',?,?,?,'published','2026-11-27','2026-11-27')",args:[id,id,a.key,JSON.stringify([a.key]),JSON.stringify(colors)]});
 const get=(suffix,auth=cookie)=>m.catalog(new Request(origin+'/api/admin/katalog?'+suffix,{headers:{Cookie:auth}}));
 assert.equal((await get('view=photos&id='+id+'&color=navy','')).status,401);
 const r=await get('view=photos&id='+id+'&color=navy');assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
 const data=await r.json();assert.equal(data.id,id);assert.equal(data.colorId,'navy');assert.deepEqual(data.photoKeys,[b.key,c.key]);assert.equal('history' in data,false);assert.equal('product' in data,false);
 for(const suffix of ['', '&color=missing'])assert.equal((await get('view=photos&id='+id+suffix)).status,400);
 const listed=await (await get('view=list')).json(),card=listed.products.find(p=>p.id===id);assert.deepEqual(card.photoKeys,[]);assert.ok(card.colorVariants.every(v=>!('photoKeys' in v)));
 await db.execute({sql:'UPDATE products SET deleted_at=? WHERE id=?',args:['2026-11-27',id]});assert.equal((await get('view=photos&id='+id+'&color=navy')).status,404);
});
