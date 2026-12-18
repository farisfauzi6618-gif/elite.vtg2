import type {Transaction} from '@libsql/client';
import {db,AppError} from './order-server';
import {campaignConfig,campaignFromRow,campaignBudgetRemaining,campaignBudgetUsed} from './campaign-server';
import {campaignStatus,campaignPublicationStatus,campaignDiscount,CAMPAIGN_ID} from './campaign';
import type {CampaignConfig,CampaignBannerConfig} from './campaign-types';
type Row=Record<string,unknown>;
const q=async(tx:Pick<Transaction,'execute'>,sql:string,args:(string|number|null)[]=[]) => (await tx.execute({sql,args})).rows as unknown as Row[];
const text=(v:unknown,label:string,max:number,optional=false)=>{if(typeof v!=='string'||(!optional&&!v.trim())||v.trim().length>max||/[\x00-\x1f\x7f]/.test(v))throw new AppError(400,label+' tidak valid.');return v.trim();};
const number=(v:unknown,label:string,max=10000000,optional=false)=>{if(optional&&(v===null||v===''||v===undefined))return null;if(!Number.isSafeInteger(v)||Number(v)<0||Number(v)>max)throw new AppError(400,label+' tidak valid.');return Number(v);};
function ids(value:unknown){if(!Array.isArray(value)||value.length>500||value.some(v=>typeof v!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(v)))throw new AppError(400,'Daftar produk tidak valid.');return [...new Set(value)] as string[];}
export function campaignHref(v:unknown){const s=text(v??'','Tujuan CTA',500,true);if(!s)return '';if(/[\\\r\n]/.test(s)||s.startsWith('//'))throw new AppError(400,'Tujuan CTA tidak aman.');if(s.startsWith('/')){if(/^\/(?:api|admin)(?:\/|$)/.test(s))throw new AppError(400,'CTA harus menuju halaman pelanggan.');return s;}let url:URL;try{url=new URL(s);}catch{throw new AppError(400,'Gunakan URL HTTPS atau path website.');}if(url.protocol!=='https:'||url.username||url.password)throw new AppError(400,'Tujuan CTA harus HTTPS tanpa kredensial.');return url.href;}
function validate(v:Record<string,unknown>){
 const name=text(v.name,'Nama campaign',80),description=text(v.description??'','Deskripsi',1000,true);
 if(v.type!=='product'&&v.type!=='shipping'||v.discountType!=='percentage'&&v.discountType!=='fixed'||!['Draft','Scheduled','Active'].includes(String(v.status)))throw new AppError(400,'Pilih jenis dan status campaign.');
 const value=number(v.discountValue,'Nilai diskon',v.discountType==='percentage'?100:10000000)!;if(value<1)throw new AppError(400,'Nilai diskon harus positif.');
 const cap=number(v.maximumDiscount,'Maksimum diskon',10000000,true);if(cap===0)throw new AppError(400,'Kosongkan maksimum atau isi nilai positif.');
 const minimum=number(v.minimumPurchase??0,'Minimum belanja')!,budget=number(v.budget,'Budget',100000000000,true);if(budget===0)throw new AppError(400,'Budget harus positif atau dikosongkan.');
 const start=number(v.startsAt??0,'Waktu mulai',8640000000000000)!,end=number(v.endsAt??1,'Waktu akhir',8640000000000000)!;
 if(end<=start||end-start>366*86400000)throw new AppError(400,'Periode maksimal 366 hari dan akhir harus setelah mulai.');
 const status=campaignPublicationStatus(v.status as 'Draft'|'Scheduled'|'Active',start);
 if(status!=='Draft'&&(start===0||end<=Date.now()))throw new AppError(400,'Campaign belum dapat dipublikasikan. Isi waktu mulai dan akhir dalam WIB; waktu akhir harus masih berlaku.');
 if(v.eligibility!=='all'&&v.eligibility!=='selected')throw new AppError(400,'Pilihan produk tidak valid.');
 const excluded=ids(v.excluded??[]),included=ids(v.included??[]);if(v.type==='product'&&v.eligibility==='selected'&&!included.length)throw new AppError(400,'Pilih sedikitnya satu produk.');
 const services=Array.isArray(v.services)?[...new Set(v.services)]:[];if(services.length>30||services.some(x=>typeof x!=='string'||!/^(jnt|jne):[A-Z0-9][A-Z0-9 _&+./()-]{0,39}$/.test(x)))throw new AppError(400,'Layanan pengiriman tidak valid.');
 if(!['none','text','image'].includes(String(v.bannerType)))throw new AppError(400,'Jenis banner tidak valid.');
 const b=(v.banner&&typeof v.banner==='object'?v.banner:{}) as Record<string,unknown>;
 const banner:CampaignBannerConfig={headline:text(b.headline??'','Headline',100,true),subheadline:text(b.subheadline??'','Subheadline',160,true),supportingText:text(b.supportingText??'','Teks pendukung',220,true),ctaLabel:text(b.ctaLabel??'','Label CTA',40,true),ctaHref:campaignHref(b.ctaHref)};
 if(v.bannerType==='text'&&!banner.headline)throw new AppError(400,'Isi headline banner atau pilih tanpa banner.');
 if(!!banner.ctaLabel!==!!banner.ctaHref)throw new AppError(400,'Isi label dan tujuan CTA bersamaan.');
 const asset=v.bannerAssetId==null?null:text(v.bannerAssetId,'Gambar banner',100);
 if(v.bannerType==='image'&&!asset)throw new AppError(400,'Unggah gambar banner terlebih dahulu.');
 return {name,description,type:v.type as 'product'|'shipping',status,discountType:v.discountType as 'percentage'|'fixed',discountValue:value,maximumDiscount:cap,minimumPurchase:minimum,budget,startsAt:start,endsAt:end,eligibility:String(v.eligibility),services:v.type==='shipping'?services as string[]:[],excluded:v.type==='product'?excluded:[],included:v.type==='product'&&v.eligibility==='selected'?included:[],oncePerCustomer:v.oncePerCustomer!==false,bannerType:String(v.bannerType),banner,bannerAssetId:asset};
}
async function atomic<T>(fn:(tx:Transaction)=>Promise<T>){const tx=await db().client.transaction('write');try{const r=await fn(tx);await tx.commit();return r;}catch(e){await tx.rollback();if(e instanceof Error&&/campaign_schedule_overlap/.test(e.message))throw new AppError(409,'Jadwal bentrok dengan campaign lain. Hanya satu campaign boleh aktif.');throw e;}finally{tx.close();}}
async function audit(tx:Transaction,id:string,action:string,actor:string,summary:unknown){await tx.execute({sql:'INSERT INTO website_campaign_audit VALUES(?,?,?,?,?,?)',args:[crypto.randomUUID(),id,action,actor,JSON.stringify(summary),Date.now()]});}
async function usage(tx:Pick<Transaction,'execute'>,id:string){return Number((await q(tx,'SELECT COUNT(*) n FROM orders WHERE discount_voucher_id=?',[id]))[0]?.n??0);}
export async function campaignList(){const rows=await q(db().client,'SELECT * FROM website_campaigns ORDER BY updated_at DESC,id');return {asOf:Date.now(),campaigns:rows.map(r=>{const c=campaignFromRow(r);return {...c,status:campaignStatus(c)};})};}
export async function campaignAdmin(query:string,id=CAMPAIGN_ID){
 const c=await campaignConfig(db().client,id);if(!c)throw new AppError(404,'Campaign tidak ditemukan.');
 const excluded=(await q(db().client,'SELECT product_id FROM website_campaign_exclusions WHERE campaign_id=?',[id])).map(r=>String(r.product_id)),included=(await q(db().client,'SELECT product_id FROM website_campaign_products WHERE campaign_id=?',[id])).map(r=>String(r.product_id));
 const pattern='%'+query.slice(0,80).replace(/[\\%_]/g,'\\$&')+'%';
 const products=await q(db().client,`SELECT p.id,p.name,p.public_code,p.public_number,p.photo_key,p.price,(SELECT MAX(v.unit_cost+v.additional_cost) FROM finance_lots l JOIN finance_lot_versions v ON v.lot_id=l.id WHERE l.product_id=p.id AND v.revision=(SELECT MAX(v2.revision) FROM finance_lot_versions v2 WHERE v2.lot_id=l.id)) recorded_cost FROM products p WHERE p.deleted_at IS NULL AND p.status='published' AND EXISTS(SELECT 1 FROM size_groups g WHERE g.product_id=p.id AND g.qty>0) AND (p.name LIKE ? ESCAPE char(92) OR p.public_code LIKE ? ESCAPE char(92) OR ('E'||CAST(p.public_number AS TEXT)) LIKE ? ESCAPE char(92)) ORDER BY p.name,p.id LIMIT 100`,[pattern,pattern,pattern]);
 const verified="payment_state='payment_confirmed' AND confirmed_at IS NOT NULL AND status NOT IN ('cancelled','expired') AND (COALESCE(order_type,'normal')!='reserve' OR reservation_status='PAID')";
 const [metrics]=await q(db().client,`SELECT COUNT(*) invoices,COALESCE(SUM(CASE WHEN ${verified} THEN 1 ELSE 0 END),0) verified_orders,COALESCE(SUM(CASE WHEN ${verified} THEN total ELSE 0 END),0) revenue,COALESCE(SUM(CASE WHEN ${verified} THEN item_amount ELSE 0 END),0) net_goods_revenue,COALESCE(SUM(CASE WHEN ${verified} THEN discount_amount ELSE 0 END),0) verified_discount,COALESCE(SUM(CASE WHEN ${verified} THEN COALESCE(json_extract(campaign_snapshot,'$.shipping_discount_amount'),0) ELSE 0 END),0) shipping_discount,COALESCE(SUM(CASE WHEN ${verified} THEN quantity ELSE 0 END),0) verified_units,COALESCE(SUM(CASE WHEN order_type='reserve' AND reservation_started_at IS NOT NULL AND payment_state!='payment_confirmed' THEN 1 ELSE 0 END),0) deposits_confirmed FROM orders WHERE discount_voucher_id=?`,[id]);
 const orders=await q(db().client,'SELECT id,created_at,order_type,reservation_status,status,payment_state,confirmed_at,item_subtotal,discount_amount,item_amount,campaign_snapshot FROM orders WHERE discount_voucher_id=? ORDER BY created_at DESC LIMIT 50',[id]);
 const remaining=await campaignBudgetRemaining(db().client,c);
 return {config:c,status:campaignStatus(c),excluded,included,products,metrics:({...metrics,average_discount:Number(metrics?.verified_orders)?Math.floor((Number(metrics.verified_discount)+Number(metrics.shipping_discount))/Number(metrics.verified_orders)):0} as Row),orders,budget:{limit:c.budget,remaining},audit:await q(db().client,'SELECT action,summary,created_at FROM website_campaign_audit WHERE campaign_id=? ORDER BY created_at DESC LIMIT 20',[id])};
}
export async function saveCampaign(input:Record<string,unknown>,actor:string){
 const data=validate(input),id=input.id==null?crypto.randomUUID():text(input.id,'Campaign ID',100),editing=input.id!=null;
 return atomic(async tx=>{
  const current=await campaignConfig(tx,id);if(editing&&(!current||current.revision!==input.revision))throw new AppError(409,'Campaign berubah dari perangkat lain. Muat ulang.');
  if(current?.lifecycle==='archived')throw new AppError(409,'Campaign arsip tidak dapat diubah. Gunakan Duplicate.');
  if(current&&campaignStatus(current)==='Ended'&&data.status!=='Draft')throw new AppError(409,'Campaign berakhir tidak bisa diaktifkan lewat Edit. Duplicate menjadi Draft lalu tentukan jadwal baru.');
  if(data.budget!=null&&current){const actuallyUsed=await campaignBudgetUsed(tx,current.id);if(data.budget<actuallyUsed)throw new AppError(409,'Budget tidak boleh lebih kecil dari subsidi yang sudah dipakai atau ditahan invoice valid.');}
  if(data.bannerAssetId&&!(await q(tx,'SELECT id FROM website_campaign_banner_assets WHERE id=?',[data.bannerAssetId]))[0])throw new AppError(400,'Aset banner tidak ditemukan.');
  const productIds=[...new Set([...data.excluded,...data.included])];if(productIds.length>500)throw new AppError(400,'Maksimal 500 pilihan produk per campaign.');if(productIds.length&&(await q(tx,'SELECT id FROM products WHERE id IN ('+productIds.map(()=>'?').join(',')+')',productIds)).length!==productIds.length)throw new AppError(400,'Produk campaign tidak ditemukan.');
  const enabled=data.status!=='Draft',values=[Number(enabled),data.startsAt,data.endsAt,Date.now(),actor,data.name,data.type,data.description,enabled?'published':'draft',data.discountType,data.discountValue,data.maximumDiscount,data.minimumPurchase,data.eligibility,JSON.stringify(data.services),data.budget,Number(data.oncePerCustomer),data.bannerType,JSON.stringify(data.banner),data.bannerAssetId];
  if(editing)await tx.execute({sql:'UPDATE website_campaigns SET enabled=?,starts_at=?,ends_at=?,revision=revision+1,updated_at=?,updated_by=?,name=?,campaign_type=?,description=?,lifecycle=?,discount_type=?,discount_value=?,maximum_discount=?,minimum_purchase=?,eligibility=?,shipping_services=?,budget=?,once_per_customer=?,banner_type=?,banner_json=?,banner_asset_id=? WHERE id=?',args:[...values,id]});
  else await tx.execute({sql:'INSERT INTO website_campaigns(enabled,starts_at,ends_at,updated_at,updated_by,name,campaign_type,description,lifecycle,discount_type,discount_value,maximum_discount,minimum_purchase,eligibility,shipping_services,budget,once_per_customer,banner_type,banner_json,banner_asset_id,id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',args:[...values,id]});
  await tx.execute({sql:'DELETE FROM website_campaign_exclusions WHERE campaign_id=?',args:[id]});await tx.execute({sql:'DELETE FROM website_campaign_products WHERE campaign_id=?',args:[id]});
  const selections=[...data.excluded.map(product=>({sql:'INSERT INTO website_campaign_exclusions VALUES(?,?)',args:[id,product]})),...data.included.map(product=>({sql:'INSERT INTO website_campaign_products VALUES(?,?)',args:[id,product]}))];if(selections.length)await tx.batch(selections);
  await audit(tx,id,editing?'edit':'create',actor,{name:data.name,status:data.status,type:data.type});return {ok:true,id};
 });
}
export async function campaignAction(id:string,action:string,revision:unknown,actor:string){
 return atomic(async tx=>{
  const c=await campaignConfig(tx,id);if(!c||c.revision!==revision)throw new AppError(409,'Campaign berubah. Muat ulang.');
  const status=campaignStatus(c),used=await usage(tx,id);
  if(action==='duplicate'){
   const next=crypto.randomUUID();await tx.execute({sql:"INSERT INTO website_campaigns(id,enabled,starts_at,ends_at,revision,updated_at,updated_by,name,campaign_type,description,lifecycle,discount_type,discount_value,maximum_discount,minimum_purchase,eligibility,shipping_services,budget,once_per_customer,banner_type,banner_json,banner_asset_id) SELECT ?,0,0,1,1,?,?,substr(name||' (copy)',1,80),campaign_type,description,'draft',discount_type,discount_value,maximum_discount,minimum_purchase,eligibility,shipping_services,budget,once_per_customer,banner_type,banner_json,banner_asset_id FROM website_campaigns WHERE id=?",args:[next,Date.now(),actor,id]});
   await tx.execute({sql:'INSERT INTO website_campaign_exclusions SELECT ?,product_id FROM website_campaign_exclusions WHERE campaign_id=?',args:[next,id]});await tx.execute({sql:'INSERT INTO website_campaign_products SELECT ?,product_id FROM website_campaign_products WHERE campaign_id=?',args:[next,id]});await audit(tx,next,'duplicate',actor,{source:id,newScheduleRequired:true});return {ok:true,id:next};
  }
  if(status==='Archived'&&action!=='duplicate')throw new AppError(409,'Campaign arsip hanya dapat diduplikasi.');
  if(action==='activate'){
   if(status==='Ended'||status==='Archived'||c.endsAt<=Date.now()||!c.startsAt)throw new AppError(409,'Tentukan jadwal baru melalui Duplicate; campaign berakhir tidak diaktifkan ulang otomatis.');
   await tx.execute({sql:"UPDATE website_campaigns SET enabled=1,lifecycle='published',revision=revision+1,updated_at=?,updated_by=? WHERE id=?",args:[Date.now(),actor,id]});
  }else if(action==='end'){
   if(status!=='Active')throw new AppError(409,'Hanya campaign aktif yang dapat diakhiri.');await tx.execute({sql:'UPDATE website_campaigns SET enabled=0,ends_at=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=?',args:[Math.max(c.startsAt+1,Date.now()),Date.now(),actor,id]});
  }else if(action==='deactivate')await tx.execute({sql:"UPDATE website_campaigns SET enabled=0,lifecycle='draft',revision=revision+1,updated_at=?,updated_by=? WHERE id=?",args:[Date.now(),actor,id]});
  else if(action==='archive'||action==='delete'&&used){
   if(status==='Active')throw new AppError(409,'Akhiri campaign aktif sebelum diarsipkan.');await tx.execute({sql:"UPDATE website_campaigns SET enabled=0,lifecycle='archived',revision=revision+1,updated_at=?,updated_by=? WHERE id=?",args:[Date.now(),actor,id]});
  }else if(action==='delete'){
   if(status==='Active'||status==='Ended'&&used)throw new AppError(409,'Akhiri atau arsipkan campaign terlebih dahulu.');await tx.execute({sql:'DELETE FROM website_campaign_exclusions WHERE campaign_id=?',args:[id]});await tx.execute({sql:'DELETE FROM website_campaign_products WHERE campaign_id=?',args:[id]});await tx.execute({sql:'DELETE FROM website_campaigns WHERE id=?',args:[id]});
  }else throw new AppError(400,'Tindakan campaign tidak dikenal.');
  await audit(tx,id,action,actor,{name:c.name,archived:action==='archive'||action==='delete'&&used>0});return {ok:true,id,archived:action==='archive'||action==='delete'&&used>0};
 });
}
// Compatibility for the previous admin endpoint; all new UI uses explicit IDs/actions.
export async function saveCampaignSettings(input:unknown,actor:string){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError(400,'Pengaturan tidak valid.');const v=input as Record<string,unknown>,c=await campaignConfig(db().client,CAMPAIGN_ID);if(!c)throw new AppError(404,'Campaign lama tidak ditemukan.');
 if(c.revision!==v.revision)throw new AppError(409,'Pengaturan berubah dari perangkat lain.');
 return saveCampaign({...c,...v,id:c.id,type:c.type,discountType:c.discountType,discountValue:c.discountValue,status:v.enabled?(Number(v.startsAt)>Date.now()?'Scheduled':'Active'):'Draft',included:[]},actor);
}
export function campaignSimulation(c:CampaignConfig,goods:number,shipping:number){const product=c.type==='product'&&goods>=c.minimumPurchase?campaignDiscount(c.discountType,c.discountValue,c.maximumDiscount,goods):0,ship=c.type==='shipping'&&goods>=c.minimumPurchase?campaignDiscount(c.discountType,c.discountValue,c.maximumDiscount,shipping):0;return {productOriginal:goods,productDiscount:product,productFinal:goods-product,shippingOriginal:shipping,shippingDiscount:ship,shippingFinal:shipping-ship,total:goods-product+shipping-ship};}
