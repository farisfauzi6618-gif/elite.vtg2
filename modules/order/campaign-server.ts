import type {Transaction} from '@libsql/client';
import {db,AppError,hash} from './order-server';
import type {Order} from './order-types';
import type {RewardQuote} from './rewards';
import {CAMPAIGN_ID,campaignActive,normalizedCampaignPhone,type CampaignConfig} from './campaign';
type Reader=Pick<Transaction,'execute'>;
export async function campaignConfig(reader:Reader=db().client):Promise<CampaignConfig|null>{
 try{const r=(await reader.execute({sql:'SELECT enabled,starts_at,ends_at,revision FROM website_campaigns WHERE id=?',args:[CAMPAIGN_ID]})).rows[0];return r?{enabled:!!r.enabled,startsAt:Number(r.starts_at),endsAt:Number(r.ends_at),revision:Number(r.revision)}:null;}
 catch(e){if(e instanceof Error&&/no such table.*website_campaigns/i.test(e.message))return null;throw e;}
}
export async function publicCampaign(productIds?:string[],knownConfig?:CampaignConfig|null){
 const c=knownConfig===undefined?await campaignConfig():knownConfig;
 const schedule={enabled:c?.enabled??false,active:campaignActive(c),startsAt:c?.startsAt??null,endsAt:c?.endsAt??null};
 if(!productIds)return schedule;
 // IDs come from the already-public listing, not an unbounded public exclusion list.
 const ids=[...new Set(productIds)].slice(0,100);
 const excluded=c?.enabled&&Date.now()<c.endsAt&&ids.length?(await db().client.execute({sql:`SELECT product_id FROM website_campaign_exclusions WHERE campaign_id=? AND product_id IN (${ids.map(()=>'?').join(',')})`,args:[CAMPAIGN_ID,...ids]})).rows.map(r=>String(r.product_id)):[];
 return {...schedule,excludedProductIds:excluded};
}
export async function campaignKeys(customerId:string|null,phone:unknown){
 const n=normalizedCampaignPhone(phone),keys:string[]=[];
 if(n)keys.push(await hash(CAMPAIGN_ID+':phone:'+n));
 if(customerId)keys.push(await hash(CAMPAIGN_ID+':account:'+customerId));
 return keys;
}
// A confirmed deposit consumes the one-use entitlement even if a Reserve later expires.
const retainedClaim=`(o.confirmed_at IS NOT NULL OR o.payment_state='payment_confirmed' OR o.reservation_started_at IS NOT NULL OR o.proof_key IS NOT NULL OR (o.status NOT IN ('cancelled','expired') AND o.created_at>=?))`;
export async function campaignEligibility(reader:Reader,customerId:string|null,phone:unknown,orderId=''){
 const keys=await campaignKeys(customerId,phone);
 for(const key of keys){const prior=(await reader.execute({sql:`SELECT c.order_id FROM website_campaign_claims c JOIN orders o ON o.id=c.order_id WHERE c.campaign_id=? AND c.identity_hash=? AND c.order_id!=? AND ${retainedClaim} LIMIT 1`,args:[CAMPAIGN_ID,key,orderId,Date.now()-7*86400000]})).rows[0];if(prior)return false;}
 return true;
}
export async function campaignContext(reader:Reader,customerId:string|null,phone:unknown,orderId?:string){
 const c=await campaignConfig(reader);if(!campaignActive(c))return null;
 const excluded=(await reader.execute({sql:'SELECT product_id FROM website_campaign_exclusions WHERE campaign_id=?',args:[CAMPAIGN_ID]})).rows.map(r=>String(r.product_id));
 return {config:c!,excluded,eligible:await campaignEligibility(reader,customerId,phone,orderId)};
}
export async function saveCampaignClaim(tx:Transaction,order:Pick<Order,'id'|'phone'|'customer_id'>){
 const keys=await campaignKeys(order.customer_id??null,order.phone);
 if(!normalizedCampaignPhone(order.phone))throw new AppError(400,'Periksa nomor WhatsApp untuk promo 12.12.');
 if(!await campaignEligibility(tx,order.customer_id??null,order.phone,order.id))throw new AppError(409,'Promo 12.12 sudah digunakan atau tersimpan di invoice lain. Lanjutkan invoice tersebut.');
 await tx.execute({sql:"UPDATE orders SET status='expired',payment_state='expired',reservation_status=CASE WHEN order_type='reserve' THEN 'EXPIRED' ELSE reservation_status END WHERE status='awaiting_proof' AND proof_key IS NULL AND reservation_started_at IS NULL AND confirmed_at IS NULL AND created_at<? AND id IN (SELECT order_id FROM website_campaign_claims WHERE campaign_id=?)",args:[Date.now()-7*86400000,CAMPAIGN_ID]});
 // Replace only obsolete unpaid claims. Proof/confirmed/started Reserve claims never release.
 for(const key of keys){
  await tx.execute({sql:`DELETE FROM website_campaign_claims WHERE campaign_id=? AND identity_hash=? AND order_id!=? AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.id=website_campaign_claims.order_id AND ${retainedClaim})`,args:[CAMPAIGN_ID,key,order.id,Date.now()-7*86400000]});
  await tx.execute({sql:'INSERT INTO website_campaign_claims(campaign_id,identity_hash,order_id,created_at) VALUES(?,?,?,?) ON CONFLICT(campaign_id,identity_hash) DO UPDATE SET order_id=excluded.order_id WHERE website_campaign_claims.order_id=excluded.order_id',args:[CAMPAIGN_ID,key,order.id,Date.now()]});
 }
}
export function storedCampaignQuote(order:Order,loggedIn:boolean):RewardQuote{return {subtotal:order.item_subtotal??order.item_amount??order.total,discount:order.discount_amount??0,net:order.item_amount??order.total,selected:{id:CAMPAIGN_ID,label:order.discount_label??'ELITE 12.12 Discount',discount:order.discount_amount??0,applicable:true,requirement:null},options:[],loggedIn,personalPrice:null};}
