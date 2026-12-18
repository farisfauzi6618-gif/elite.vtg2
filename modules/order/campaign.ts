import type {RewardLine,RewardQuote,RewardRule,RewardOption} from './rewards';
import {evaluateReward} from './rewards';
import type {CampaignConfig,CampaignSnapshot,ShippingBenefit} from './campaign-types';
import type {ShippingQuote} from './shipping-types';
export type {CampaignConfig,PublicCampaign,CampaignSnapshot} from './campaign-types';
// Historical identity only; new campaign rules always come from configuration.
export function campaignPublicationStatus(status:'Draft'|'Scheduled'|'Active',startsAt:number,now=Date.now()):'Draft'|'Scheduled'|'Active'{
 return status==='Draft'?'Draft':startsAt>now?'Scheduled':'Active';
}
export const CAMPAIGN_ID='elite-1212-2026';
export const CAMPAIGN_LABEL='ELITE 12.12 Discount';
export const CAMPAIGN_START=Date.parse('2026-12-12T00:00:00+07:00');
export const CAMPAIGN_END=Date.parse('2026-12-15T00:00:00+07:00');
export type CampaignState={active:boolean;eligible:boolean;reason:string|null;endsAt:number;id?:string;type?:'product'|'shipping';oncePerCustomer?:boolean;budgetLimited?:boolean};
export const campaignActive=(c:Pick<CampaignConfig,'enabled'|'startsAt'|'endsAt'>&Partial<CampaignConfig>|null,now=Date.now())=>!!c?.enabled&&c.lifecycle!=='draft'&&c.lifecycle!=='archived'&&now>=c.startsAt&&now<c.endsAt;
export function campaignStatus(c:CampaignConfig,now=Date.now()):import('./campaign-types').CampaignStatus {return c.lifecycle==='archived'?'Archived':c.lifecycle==='draft'?'Draft':now>=c.endsAt?'Ended':!c.enabled?'Draft':now<c.startsAt?'Scheduled':'Active';}
export function campaignDisplayVersion(c:CampaignConfig|null,now=Date.now()){return c?[c.id,c.revision,c.globalRevision,Number(c.enabled),c.startsAt,c.endsAt,Number(campaignActive(c,now))].join(':'):'off';}
export function normalizedCampaignPhone(value:unknown){if(typeof value!=='string')return null;let n=value.replace(/[\s()+.-]/g,'');if(n.startsWith('0'))n='62'+n.slice(1);return /^\d{9,15}$/.test(n)?n:null;}
export function campaignDiscount(type:'percentage'|'fixed',value:number,maximum:number|null,amount:number){
 if(!Number.isSafeInteger(amount)||amount<0||!Number.isSafeInteger(value)||value<0||type==='percentage'&&value>100||maximum!=null&&(!Number.isSafeInteger(maximum)||maximum<0))return 0;
 return Math.max(0,Math.min(amount,maximum??amount,type==='percentage'?Math.floor(amount*value/100):value));
}
export function campaignRule(c:CampaignConfig):RewardRule {return {id:c.id,label:c.name,ownerUserId:null,type:c.discountType,percentage:c.discountType==='percentage'?c.discountValue:null,fixedAmount:c.discountType==='fixed'?c.discountValue:null,minimumOrder:c.minimumPurchase,maximumDiscount:c.maximumDiscount,validFrom:c.startsAt,validUntil:c.endsAt,usageLimit:null,usageCount:0,reservedCount:0,categories:[],products:[],firstOrderOnly:false,active:true};}
export function shippingCampaignDiscount(c:Pick<CampaignConfig,'discountType'|'discountValue'|'maximumDiscount'|'minimumPurchase'|'services'>,goods:number,q?:ShippingQuote|null){
 if(!q||q.country==='MY'||q.paymentMode==='collect'||!Number.isSafeInteger(q.amount)||q.amount<=0||goods<c.minimumPurchase||q.expiresAt<=Date.now())return 0;
 const key=(q.courier??'jnt')+':'+q.service.toUpperCase();if(c.services.length&&!c.services.includes(key))return 0;
 return campaignDiscount(c.discountType,c.discountValue,c.maximumDiscount,q.amount);
}
export function campaignOffers(lines:RewardLine[],rules:RewardRule[],eligible:boolean,excluded:string[],loggedIn:boolean,c:CampaignConfig,included:string[]=[],shipping?:ShippingQuote|null,remaining:number|null=null):RewardQuote {
 const regular=lines.map(l=>({...l,amount:l.regularAmount??l.amount}));
 const saleSubtotal=lines.reduce((s,l)=>s+l.amount,0),subtotal=regular.reduce((s,l)=>s+l.amount,0),baseShipping=shipping?.paymentMode==='collect'?0:shipping?.amount??0;
 const selectedLines=regular.filter(l=>!!l.productId&&!excluded.includes(l.productId)&&(c.eligibility!=='selected'||included.includes(l.productId)));
 const option:RewardOption=c.type==='product'?evaluateReward({...campaignRule(c),minimumOrder:0},selectedLines):{id:c.id,label:c.name,discount:0,applicable:false,requirement:null as string|null,shippingDiscount:0};
 const ship=c.type==='shipping'?shippingCampaignDiscount(c,subtotal,shipping):0;
 if(c.type==='shipping'){option.shippingDiscount=ship;option.applicable=ship>0;}
 let reason:string|null=null;
 if(!eligible)reason='Promo sudah digunakan atau tersimpan di invoice lain.';
 else if(subtotal<c.minimumPurchase)reason='Minimum belanja campaign belum terpenuhi.';
 else if(c.type==='product'&&!selectedLines.length)reason='Barang ini tidak mengikuti campaign.';
 else if(c.type==='shipping'&&shipping?.paymentMode==='collect')reason='Promo ongkir hanya untuk ongkir yang dibayar melalui website.';
 else if(c.type==='shipping'&&!ship)reason=shipping?'Layanan atau tarif ini belum memenuhi promo ongkir.':'Pilih alamat dan layanan untuk menghitung promo ongkir.';
 const benefit=option.discount+(option.shippingDiscount??0);
 if(remaining!=null&&benefit>remaining)reason='Kuota campaign tidak cukup untuk transaksi ini.';
 if(reason){option.discount=0;option.shippingDiscount=0;option.applicable=false;option.requirement=reason;}
 const options=[...rules.map(r=>evaluateReward(r,regular)),option];
 const best=options.filter(o=>o.applicable).sort((a,b)=>(b.discount+(b.shippingDiscount??0))-(a.discount+(a.shippingDiscount??0))||a.id.localeCompare(b.id))[0];
 const bestTotal=best?subtotal-best.discount+baseShipping-(best.shippingDiscount??0):Infinity;
 const wins=!!best&&bestTotal<saleSubtotal+baseShipping;
 const discount=wins?best.discount:0,shipDiscount=wins?best.shippingDiscount??0:0;
 const result:RewardQuote={subtotal:wins?subtotal:saleSubtotal,discount,net:(wins?subtotal:saleSubtotal)-discount,selected:wins?best:null,options,loggedIn,personalPrice:null,campaign:{active:true,eligible:!reason,reason,endsAt:c.endsAt,id:c.id,type:c.type,oncePerCustomer:c.oncePerCustomer,budgetLimited:c.budget!=null}};
 if(c.type==='shipping')result.protectionSubtotal=subtotal;
 if(shipping)result.shipping={original:baseShipping,discount:shipDiscount,final:baseShipping-shipDiscount,quoteId:shipping.id,paymentMode:shipping.paymentMode??'prepaid'} satisfies ShippingBenefit;
 if(wins&&best.id===c.id)result.campaignSelection={id:c.id,name:c.name,type:c.type,revision:c.revision,discountType:c.discountType,discountValue:c.discountValue,maximumDiscount:c.maximumDiscount,minimumPurchase:c.minimumPurchase,services:c.services,eligibleProducts:selectedLines.map(l=>l.productId!).filter(Boolean),productDiscount:discount,shippingDiscount:shipDiscount};
 return result;
}
export function storedCampaignSnapshot(o:{campaign_snapshot?:string|null;campaign?:CampaignSnapshot|null}):CampaignSnapshot|null{
 if(o.campaign)return o.campaign;
 if(!o.campaign_snapshot)return null;try{const s=JSON.parse(o.campaign_snapshot);return s&&typeof s.campaign_id==='string'&&['product','shipping'].includes(s.campaign_type)&&[s.product_discount_amount,s.shipping_original,s.shipping_discount_amount,s.shipping_final,s.total_order_after_discount].every(n=>Number.isSafeInteger(n)&&n>=0)?s:null;}catch{return null;}
}
