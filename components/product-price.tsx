'use client';
import {useI18n} from '@/components/i18n';

import type {PublicCampaign} from '@/modules/order/campaign';
import {campaignCardPrice} from '@/modules/catalog/campaign-preview';
import {availableGroups,isSold,isReserved,money,displayPrice,type Product,type SizeGroup} from '@/modules/catalog/catalog-types';
import {groupPricing,parentPricing} from '@/modules/catalog/sale-price';
export function ProductPrice({product,group,detail=false,className,campaign,now}:{product:Product;group?:SizeGroup;detail?:boolean;className?:string;campaign?:PublicCampaign|null;now?:number}){const {t}=useI18n();
 const preview=campaignCardPrice(product,campaign,now);
 const range=(min:number,max:number)=>min===max?money(min):money(min)+'–'+money(max);
 if(preview)return <div className="product-card-price campaign-card-price" aria-label={t("Estimasi promo untuk 1 barang; batas diskon per transaksi")}><span className="campaign-card-label">{campaign?.name??'ELITE Campaign'}</span><del className="regular-price"><span className="sr-only">{t("Harga normal ")}</span>{range(preview.regularMin,preview.regularMax)}</del><span className="actual-price">{range(preview.min,preview.max)}</span></div>;
 const groups=group?[group]:isSold(product)||isReserved(product)?product.groups:availableGroups(product),values=groups.map(g=>groupPricing(product,g));
 const uniform=values.length>0&&values.every(v=>v.regular===values[0].regular&&v.sale===values[0].sale),pricing=uniform?values[0]:values.length?null:parentPricing(product);
 const active=pricing?.sale!=null;
 return <div className={(className??(detail?'detail-price':'product-card-price'))+(active?' has-sale-price':'')}>
  {detail&&active&&pricing.title&&values.every(v=>v.title===pricing.title)&&<span className="discount-title">{pricing.title}</span>}
  {active&&<del className="regular-price"><span className="sr-only">{t("Harga normal ")}</span>{money(pricing.regular)}</del>}
  <span className="actual-price">{group?money(pricing?.price):active?money(pricing.price):displayPrice(product)}</span>
 </div>;
}
