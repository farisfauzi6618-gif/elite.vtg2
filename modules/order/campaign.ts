import type {RewardLine,RewardQuote,RewardRule} from './rewards';
import {evaluateReward} from './rewards';
export const CAMPAIGN_ID='elite-1212-2026';
export const CAMPAIGN_LABEL='ELITE 12.12 Discount';
export const CAMPAIGN_START=Date.parse('2026-12-12T00:00:00+07:00');
export const CAMPAIGN_END=Date.parse('2026-12-15T00:00:00+07:00');
export type CampaignConfig={enabled:boolean;startsAt:number;endsAt:number;revision:number};
export type PublicCampaign={enabled?:boolean;active:boolean;startsAt:number|null;endsAt:number|null;excludedProductIds?:string[]};
export function campaignDisplayVersion(c:CampaignConfig|null,now=Date.now()){
 return c?[c.revision,Number(c.enabled),c.startsAt,c.endsAt,Number(campaignActive(c,now))].join(':'):'off';
}
export type CampaignState={active:boolean;eligible:boolean;reason:string|null;endsAt:number};
export const campaignActive=(c:CampaignConfig|null,now=Date.now())=>!!c?.enabled&&now>=c.startsAt&&now<c.endsAt;
export function normalizedCampaignPhone(value:unknown){
 if(typeof value!=='string')return null;
 let n=value.replace(/[\s()+.-]/g,'');if(n.startsWith('0'))n='62'+n.slice(1);
 return /^\d{9,15}$/.test(n)?n:null;
}
export function campaignRule():RewardRule{return {id:CAMPAIGN_ID,label:CAMPAIGN_LABEL,ownerUserId:null,type:'percentage',percentage:12,fixedAmount:null,minimumOrder:0,maximumDiscount:50000,validFrom:CAMPAIGN_START,validUntil:CAMPAIGN_END,usageLimit:null,usageCount:0,reservedCount:0,categories:[],products:[],firstOrderOnly:false,active:true};}
/** Compare complete order schemes, never a voucher on an already discounted price.
 * Existing sale pricing wins ties; a campaign/voucher uses regular prices for ALL lines.
 * Excluded campaign lines retain regular prices in that scheme. The existing sale
 * scheme remains a separate candidate, so the buyer is never charged more.
 */
export function campaignOffers(lines:RewardLine[],rules:RewardRule[],eligible:boolean,excluded:string[],loggedIn:boolean):RewardQuote {
 const regular=lines.map(l=>({...l,amount:l.regularAmount??l.amount}));
 const saleSubtotal=lines.reduce((s,l)=>s+l.amount,0),subtotal=regular.reduce((s,l)=>s+l.amount,0);
 const campaign=evaluateReward(campaignRule(),regular.filter(l=>!!l.productId&&!excluded.includes(l.productId)));
 if(!eligible){campaign.discount=0;campaign.applicable=false;campaign.requirement='Promo hanya 1x per akun/nomor WhatsApp; mungkin tersimpan di invoice lain.';}
 if(!campaign.applicable&&eligible)campaign.requirement='Barang ini tidak mengikuti promo 12.12.';
 const options=[...rules.map(r=>evaluateReward(r,regular)),campaign];
 const best=options.filter(o=>o.applicable).sort((a,b)=>b.discount-a.discount||a.id.localeCompare(b.id))[0];
 if(!best||subtotal-best.discount>=saleSubtotal)return {subtotal:saleSubtotal,discount:0,net:saleSubtotal,selected:null,options,loggedIn,personalPrice:null};
 return {subtotal,discount:best.discount,net:subtotal-best.discount,selected:best,options,loggedIn,personalPrice:null};
}
