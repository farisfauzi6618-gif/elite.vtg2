import type {Product} from './catalog-types';
import {availableGroups,isSold,isReserved} from './catalog-types';
import {groupPricing} from './sale-price';
import {orderingLocked} from './product-schedule';
import {campaignDiscount} from '@/modules/order/campaign';
import type {PublicCampaign} from '@/modules/order/campaign';

// A public one-item estimate only. No account, voucher, stock or price is mutated;
// the order-level cap and customer entitlement remain authoritative at checkout.
export function campaignCardPrice(product:Product,campaign:PublicCampaign|null|undefined,now=Date.now()){
 if(campaign?.type!=='product'||campaign.discountType==null||campaign.discountValue==null||campaign.redeemable===false||!campaign?.enabled||campaign.startsAt==null||campaign.endsAt==null||now<campaign.startsAt||now>=campaign.endsAt||campaign.excludedProductIds===undefined||campaign.excludedProductIds.includes(product.id)||(campaign.eligibility==='selected'&&!campaign.includedProductIds?.includes(product.id))||product.status!=='published'||product.deletedAt||product.soldAt||isSold(product)||isReserved(product)||orderingLocked(product,now))return null;
 const prices=availableGroups(product).map(g=>groupPricing(product,g));
 if(!prices.length||prices.some(p=>!Number.isSafeInteger(p.regular)||Number(p.regular)<1||p.price==null))return null;
 const rows=prices.map(p=>({regular:Number(p.regular),current:Number(p.price),promo:Math.min(Number(p.price),Number(p.regular)<(campaign.minimumPurchase??0)?Number(p.regular):Number(p.regular)-campaignDiscount(campaign.discountType!,campaign.discountValue!,campaign.maximumDiscount??null,Number(p.regular)))}));
 if(!rows.some(p=>p.promo<p.current))return null;
 return {regularMin:Math.min(...rows.map(p=>p.regular)),regularMax:Math.max(...rows.map(p=>p.regular)),min:Math.min(...rows.map(p=>p.promo)),max:Math.max(...rows.map(p=>p.promo))};
}
