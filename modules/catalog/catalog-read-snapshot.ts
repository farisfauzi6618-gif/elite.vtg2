import {createHash} from 'node:crypto';
import {db,readProducts} from './server';
import {readTaxonomy} from './taxonomy-service';

// Every request checks a database revision and an indexed time boundary first.
// No TTL can hide stock changes, scheduled releases or Reserve/SOLD transitions.
async function catalogVersion(now=Date.now()){
 const row=await db().prepare('SELECT revision,(SELECT MAX(at) FROM catalog_time_events WHERE at<=?) AS clock,(SELECT bytes FROM photo_public_budget WHERE id=1) AS media FROM catalog_revision WHERE id=1').bind(now).first<{revision:number;clock:number|null;media:number|null}>();
 if(!row)throw Error('Catalog revision unavailable');
 return {catalog:`${row.revision}:${row.clock??0}`,media:row.media??0};
}
export async function catalogStamp(now=Date.now()){return (await catalogVersion(now)).catalog}
type Snapshot={products:Awaited<ReturnType<typeof readProducts>>;taxonomy:Awaited<ReturnType<typeof readTaxonomy>>};
let cached:{key:string;promise:Promise<Snapshot>}|undefined;
export function clearCatalogSnapshot(){cached=undefined}
function loadSnapshot(key:string){
 if(cached?.key===key)return cached.promise;
 const entry={key,promise:Promise.all([readProducts(false,true),readTaxonomy()]).then(([products,taxonomy])=>({products,taxonomy}))};cached=entry;
 void entry.promise.then(value=>{if(JSON.stringify(value).length>3*1024*1024&&cached===entry)cached=undefined},()=>{if(cached===entry)cached=undefined});
 return entry.promise;
}
export async function versionedCatalogResponse(request:Request,render:(snapshot:Snapshot)=>Record<string,unknown>|Promise<Record<string,unknown>>,variant?:{key:string;current:()=>Promise<string>}){
 const version=await catalogVersion(),before=version.catalog,url=new URL(request.url),etag='W/"catalog-rev-'+createHash('sha256').update((process.env.VERCEL_GIT_COMMIT_SHA??'local-v1')+'\n'+url.pathname+url.search+'\n'+before+'\nmedia:'+version.media+(variant?'\n'+variant.key:'')).digest('hex')+'"';
 const headers=new Headers({'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-ELITE-Server-Time':new Date().toISOString()});
 if(request.headers.get('if-none-match')?.split(',').some(value=>value.trim()===etag)){headers.set('ETag',etag);return new Response(null,{status:304,headers})}
 const value=await loadSnapshot(before),data=await render(value),after=await catalogVersion();
 const variantUnchanged=!variant||variant.key===await variant.current();
 if(before===after.catalog&&version.media===after.media&&variantUnchanged)headers.set('ETag',etag);else if(before!==after.catalog&&cached?.key===before)cached=undefined;
 return Response.json(data,{headers});
}

// Server-rendered listings use the same revision/time guards as the public API.
export async function readCatalogSnapshot(){
 for(let attempt=0;attempt<2;attempt++){
  const before=await catalogStamp(),snapshot=await loadSnapshot(before);
  if(before===await catalogStamp())return snapshot;
  if(cached?.key===before)cached=undefined;
 }
 throw Error('Catalog changed while reading');
}
