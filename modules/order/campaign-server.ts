import type {Transaction} from '@libsql/client';
import {db,AppError,hash} from './order-server';
import type {Order} from './order-types';
import type {RewardQuote} from './rewards';
import type {ShippingQuote} from './shipping-types';
import type {CampaignConfig,PublicCampaign,CampaignSnapshot} from './campaign-types';
import {CAMPAIGN_ID,campaignActive,normalizedCampaignPhone,storedCampaignSnapshot,shippingCampaignDiscount} from './campaign';
import {timelyReserveProofSql} from '@/modules/catalog/reserve-inventory';
type Reader=Pick<Transaction,'execute'>;
type Row=Record<string,unknown>;
const query=async(r:Reader,sql:string,args:(string|number|null)[]=[]) => (await r.execute({sql,args})).rows as unknown as Row[];
const jsonArray=(v:unknown):string[]=>{try{const a=JSON.parse(String(v));return Array.isArray(a)&&a.every(x=>typeof x==='string')?a:[];}catch{return [];}};
export function campaignFromRow(r:Row):CampaignConfig {
 return {id:String(r.id),name:String(r.name),type:r.campaign_type as CampaignConfig['type'],description:String(r.description),lifecycle:r.lifecycle as CampaignConfig['lifecycle'],enabled:!!r.enabled,startsAt:Number(r.starts_at),endsAt:Number(r.ends_at),revision:Number(r.revision),globalRevision:String(r.global_revision??r.revision),discountType:r.discount_type as CampaignConfig['discountType'],discountValue:Number(r.discount_value),maximumDiscount:r.maximum_discount==null?null:Number(r.maximum_discount),minimumPurchase:Number(r.minimum_purchase),eligibility:r.eligibility as CampaignConfig['eligibility'],services:jsonArray(r.shipping_services),budget:r.budget==null?null:Number(r.budget),oncePerCustomer:!!r.once_per_customer,bannerType:r.banner_type as CampaignConfig['bannerType'],banner:JSON.parse(String(r.banner_json)),bannerAssetId:r.banner_asset_id==null?null:String(r.banner_asset_id)};
}
export async function campaignConfig(reader:Reader=db().client,id?:string):Promise<CampaignConfig|null>{
 try{
 const now=Date.now(),r=(await query(reader,`SELECT c.*,(SELECT revision FROM website_campaign_state WHERE id=1)||':'||COALESCE((SELECT MAX(expires_at) FROM website_campaign_budget_holds WHERE expires_at<=?),0) global_revision FROM website_campaigns c ${id?'WHERE id=?':"ORDER BY CASE WHEN enabled=1 AND lifecycle='published' AND starts_at<=? AND ends_at>? THEN 0 WHEN enabled=1 AND lifecycle='published' AND starts_at>? THEN 1 WHEN id=? THEN 2 ELSE 3 END,CASE WHEN enabled=1 AND lifecycle='published' AND ends_at>? THEN starts_at ELSE -ends_at END"} LIMIT 1`,id?[now,id]:[now,now,now,now,CAMPAIGN_ID,now]))[0];return r?campaignFromRow(r):null;
 }catch(e){if(e instanceof Error&&/no such table.*website_campaigns/i.test(e.message))return null;throw e;}
}
const retainedBudget=`(o.payment_state='payment_confirmed' OR (o.status NOT IN ('cancelled','expired') AND COALESCE(o.reservation_status,'') NOT IN ('EXPIRED','CANCELLED') AND (CASE WHEN o.reservation_started_at IS NOT NULL THEN (o.reservation_deadline>? OR ${timelyReserveProofSql('o')}) ELSE (o.proof_key IS NOT NULL OR h.expires_at>?) END)))`;
export async function campaignBudgetUsed(reader:Reader,campaignId:string,orderId=''){
 const [r]=await query(reader,`SELECT COALESCE(SUM(h.amount),0) used FROM website_campaign_budget_holds h JOIN orders o ON o.id=h.order_id WHERE h.campaign_id=? AND h.order_id!=? AND ${retainedBudget}`,[campaignId,orderId,Date.now(),Date.now()]);
 return Number(r?.used??0);
}
export async function campaignBudgetRemaining(reader:Reader,c:CampaignConfig,orderId=''){
 return c.budget==null?null:Math.max(0,c.budget-await campaignBudgetUsed(reader,c.id,orderId));
}
async function publicProjection(c:CampaignConfig,ids:string[],reader:Reader):Promise<PublicCampaign>{
 const rows=ids.length?await query(reader,`SELECT product_id,'excluded' kind FROM website_campaign_exclusions WHERE campaign_id=? AND product_id IN (${ids.map(()=>'?').join(',')}) UNION ALL SELECT product_id,'included' kind FROM website_campaign_products WHERE campaign_id=? AND product_id IN (${ids.map(()=>'?').join(',')})`,[c.id,...ids,c.id,...ids]):[];
 const remaining=await campaignBudgetRemaining(reader,c);
 return {id:c.id,name:c.name,type:c.type,discountType:c.discountType,discountValue:c.discountValue,maximumDiscount:c.maximumDiscount,minimumPurchase:c.minimumPurchase,oncePerCustomer:c.oncePerCustomer,enabled:c.enabled&&c.lifecycle==='published',active:campaignActive(c),startsAt:c.startsAt,endsAt:c.endsAt,eligibility:c.eligibility,excludedProductIds:rows.filter(r=>r.kind==='excluded').map(r=>String(r.product_id)),includedProductIds:rows.filter(r=>r.kind==='included').map(r=>String(r.product_id)),bannerType:c.bannerType,banner:c.banner,bannerAssetId:c.bannerAssetId,budgetLimited:c.budget!=null,redeemable:remaining==null||remaining>0};
}
export async function publicCampaign(productIds?:string[],knownConfig?:CampaignConfig|null):Promise<PublicCampaign>{
 const c=knownConfig===undefined?await campaignConfig():knownConfig;
 if(!c||c.lifecycle!=='published')return {enabled:false,active:false,startsAt:null,endsAt:null};
 const ids=[...new Set(productIds??[])].slice(0,100),view=await publicProjection(c,ids,db().client);
 if(!productIds){delete view.excludedProductIds;delete view.includedProductIds;}
 const [next]=await query(db().client,"SELECT * FROM website_campaigns WHERE id!=? AND enabled=1 AND lifecycle='published' AND starts_at>=? AND ends_at>? ORDER BY starts_at LIMIT 1",[c.id,c.endsAt,Date.now()]);
 if(next)view.next=await publicProjection(campaignFromRow(next),ids,db().client);
 return view;
}
export async function campaignKeys(customerId:string|null,phone:unknown,campaignId=CAMPAIGN_ID){
 const n=normalizedCampaignPhone(phone),keys:string[]=[];if(n)keys.push(await hash(campaignId+':phone:'+n));if(customerId)keys.push(await hash(campaignId+':account:'+customerId));return keys;
}
const retainedClaim=`(o.confirmed_at IS NOT NULL OR o.payment_state='payment_confirmed' OR o.reservation_started_at IS NOT NULL OR o.proof_key IS NOT NULL OR (o.status NOT IN ('cancelled','expired') AND o.created_at>=?))`;
export async function campaignEligibility(reader:Reader,customerId:string|null,phone:unknown,orderId='',campaignId=CAMPAIGN_ID){
 const c=await campaignConfig(reader,campaignId);if(!c?.oncePerCustomer)return true;
 for(const key of await campaignKeys(customerId,phone,campaignId)){if((await query(reader,`SELECT c.order_id FROM website_campaign_claims c JOIN orders o ON o.id=c.order_id WHERE c.campaign_id=? AND c.identity_hash=? AND c.order_id!=? AND ${retainedClaim} LIMIT 1`,[campaignId,key,orderId,Date.now()-7*86400000]))[0])return false;}
 return true;
}
export async function campaignContext(reader:Reader,customerId:string|null,phone:unknown,orderId?:string){
 const c=await campaignConfig(reader);if(!campaignActive(c))return null;
 const rows=await query(reader,"SELECT product_id,'excluded' kind FROM website_campaign_exclusions WHERE campaign_id=? UNION ALL SELECT product_id,'included' kind FROM website_campaign_products WHERE campaign_id=?",[c!.id,c!.id]);
 return {config:c!,excluded:rows.filter(r=>r.kind==='excluded').map(r=>String(r.product_id)),included:rows.filter(r=>r.kind==='included').map(r=>String(r.product_id)),eligible:await campaignEligibility(reader,customerId,phone,orderId,c!.id),remaining:await campaignBudgetRemaining(reader,c!,orderId)};
}
export async function saveCampaignClaim(tx:Transaction,order:Pick<Order,'id'|'phone'|'customer_id'>,campaignId=CAMPAIGN_ID){
 const c=await campaignConfig(tx,campaignId);if(!c?.oncePerCustomer)return;
 if(!normalizedCampaignPhone(order.phone))throw new AppError(400,'Periksa nomor WhatsApp untuk campaign.');
 if(!await campaignEligibility(tx,order.customer_id??null,order.phone,order.id,campaignId))throw new AppError(409,'Campaign sudah digunakan atau tersimpan di invoice lain. Lanjutkan invoice tersebut.');
 await tx.execute({sql:"UPDATE orders SET status='expired',payment_state='expired',reservation_status=CASE WHEN order_type='reserve' THEN 'EXPIRED' ELSE reservation_status END WHERE status='awaiting_proof' AND proof_key IS NULL AND reservation_started_at IS NULL AND confirmed_at IS NULL AND created_at<? AND id IN (SELECT order_id FROM website_campaign_claims WHERE campaign_id=?)",args:[Date.now()-7*86400000,campaignId]});
 for(const key of await campaignKeys(order.customer_id??null,order.phone,campaignId)){
  await tx.execute({sql:`DELETE FROM website_campaign_claims WHERE campaign_id=? AND identity_hash=? AND order_id!=? AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.id=website_campaign_claims.order_id AND ${retainedClaim})`,args:[campaignId,key,order.id,Date.now()-7*86400000]});
  await tx.execute({sql:'INSERT INTO website_campaign_claims(campaign_id,identity_hash,order_id,created_at) VALUES(?,?,?,?) ON CONFLICT(campaign_id,identity_hash) DO UPDATE SET order_id=excluded.order_id WHERE website_campaign_claims.order_id=excluded.order_id',args:[campaignId,key,order.id,Date.now()]});
 }
}
export function storedCampaignQuote(order:Order,loggedIn:boolean,shipping?:ShippingQuote):RewardQuote {
 const s=storedCampaignSnapshot(order),shipOriginal=shipping?(shipping.paymentMode==='collect'?0:shipping.amount):(s?.shipping_original??order.shipping_amount??0);
 if(s&&Date.now()>=s.reserved_until&&!order.proof_key&&!order.reservation_started_at)throw new AppError(409,'Masa pembayaran invoice campaign telah berakhir. Mulai checkout baru.');
 const shipDiscount=s?.campaign_type==='shipping'?(shipping?shippingCampaignDiscount({discountType:s.discount_type,discountValue:s.discount_value,maximumDiscount:s.maximum_discount,minimumPurchase:s.minimum_purchase,services:s.services},order.item_subtotal??order.item_amount??0,shipping):s.shipping_discount_amount):0;
 const result:RewardQuote={subtotal:order.item_subtotal??order.item_amount??order.total,discount:order.discount_amount??0,net:order.item_amount??order.total,selected:s||order.discount_voucher_id?{id:s?.campaign_id??order.discount_voucher_id!,label:s?.campaign_name??order.discount_label??'ELITE Campaign',discount:order.discount_amount??0,shippingDiscount:shipDiscount,applicable:true,requirement:null}:null,options:[],loggedIn,personalPrice:null};
 if(s){result.campaignSelection={id:s.campaign_id,name:s.campaign_name,type:s.campaign_type,revision:s.revision,discountType:s.discount_type,discountValue:s.discount_value,maximumDiscount:s.maximum_discount,minimumPurchase:s.minimum_purchase,services:s.services,eligibleProducts:s.eligible_products,productDiscount:s.product_discount_amount,shippingDiscount:shipDiscount};result.shipping={original:shipOriginal,discount:shipDiscount,final:shipOriginal-shipDiscount,quoteId:shipping?.id??s.quote_id??'',paymentMode:shipping?.paymentMode??'prepaid'};result.campaign={active:false,eligible:true,reason:'Diskon invoice ini sudah tersimpan.',endsAt:s.reserved_until,id:s.campaign_id,type:s.campaign_type};}
 return result;
}
export async function assertShippingQuoteCurrent(tx:Reader,quote:ShippingQuote){
 const [row]=await query(tx,'SELECT payload FROM shipping_quotes WHERE id=? AND expires_at>?',[quote.id,Date.now()]);if(!row)throw new AppError(409,'Tarif telah kedaluwarsa. Perbarui ongkir.');
 const saved=JSON.parse(String(row.payload)) as ShippingQuote;
 const manualMalaysia=saved.country==='MY'&&quote.country==='MY'&&saved.malaysia?.addressMode==='manual'&&quote.malaysia?.addressMode==='manual';
 if((saved.country??'ID')!==(quote.country??'ID')||saved.amount!==quote.amount||saved.grams!==quote.grams||saved.destination.id!==quote.destination.id||!manualMalaysia&&saved.destination.postalCode!==quote.destination.postalCode||saved.service!==quote.service||saved.courier!==quote.courier||!Number.isSafeInteger(saved.amount)||saved.amount<=0)throw new AppError(409,'Tarif atau tujuan berubah. Periksa ulang ongkir.');
}
export function assertExpectedCampaign(quote:RewardQuote,value:unknown){
 if(value===undefined){if(quote.campaignSelection?.type==='shipping')throw new AppError(409,'Periksa ringkasan promo ongkir sebelum melanjutkan.');return;}
 const e=value as Record<string,unknown>|null,c=quote.campaignSelection;
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).some(k=>!['id','revision','productDiscount','shippingDiscount'].includes(k))||typeof e.id!=='string'||!Number.isSafeInteger(e.revision)||!Number.isSafeInteger(e.productDiscount)||!Number.isSafeInteger(e.shippingDiscount))throw new AppError(400,'Ringkasan campaign tidak valid.');
 if(!c||e.id!==c.id||e.revision!==c.revision||e.productDiscount!==c.productDiscount||e.shippingDiscount!==c.shippingDiscount)throw new AppError(409,'Campaign atau kuota berubah. Periksa ringkasan terbaru; invoice lama tidak diubah.');
}
export async function persistCampaignSnapshot(tx:Transaction,id:string,priced:RewardQuote,quote:ShippingQuote,protectionFee:number,existing?:Order|null):Promise<string|null>{
 const c=priced.campaignSelection;if(!c)return existing?.campaign_snapshot??null;
 await assertShippingQuoteCurrent(tx,quote);
 const config=await campaignConfig(tx,c.id);if(!config)throw new AppError(409,'Campaign tidak tersedia.');
 const amount=c.productDiscount+c.shippingDiscount,remaining=await campaignBudgetRemaining(tx,config,id);
 if(remaining!=null&&amount>remaining)throw new AppError(409,'Sisa budget campaign tidak cukup. Periksa ulang ringkasan; tidak ada invoice yang diubah.');
 const original=quote.paymentMode==='collect'?0:quote.amount,final=original-c.shippingDiscount;
 if(final<0||c.shippingDiscount>original)throw new AppError(409,'Perhitungan ongkir tidak valid.');
 const snapshot:CampaignSnapshot={campaign_id:c.id,campaign_name:c.name,campaign_type:c.type,discount_type:c.discountType,discount_value:c.discountValue,maximum_discount:c.maximumDiscount,minimum_purchase:c.minimumPurchase,revision:c.revision,product_discount_amount:c.productDiscount,shipping_original:original,shipping_discount_amount:c.shippingDiscount,shipping_final:final,total_order_after_discount:priced.net+final+protectionFee,reserved_until:storedCampaignSnapshot(existing??{})?.reserved_until??(existing?.created_at??Date.now())+7*86400000,services:c.services,eligible_products:c.eligibleProducts,quote_id:quote.id,destination_id:quote.destination.id};
 await tx.execute({sql:'INSERT INTO website_campaign_budget_holds(order_id,campaign_id,amount,expires_at) VALUES(?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET campaign_id=excluded.campaign_id,amount=excluded.amount,expires_at=excluded.expires_at',args:[id,c.id,amount,snapshot.reserved_until]});
 return JSON.stringify(snapshot);
}

export async function assertCampaignPaymentWindow(tx:Reader,orderId:string){
 const [r]=await query(tx,"SELECT h.expires_at,o.proof_key,o.reservation_started_at FROM website_campaign_budget_holds h JOIN orders o ON o.id=h.order_id WHERE h.order_id=?",[orderId]);
 if(r&&!r.proof_key&&r.reservation_started_at==null&&Number(r.expires_at)<=Date.now())throw new AppError(409,'Masa pembayaran promo telah berakhir. Jangan transfer ulang; hubungi ELITE jika sudah membayar agar dana dapat diperiksa.');
}
