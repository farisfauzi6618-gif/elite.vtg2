import {shippingCountry} from '@/modules/order/malaysia-types';
import {malaysiaFlatQuote} from '@/modules/order/malaysia-server';
import {checkoutProtectionConfig,protectShippingQuotes} from '@/modules/order/shipping-protection';
import {previewRewards} from '@/modules/order/rewards-server';
import {regularJnt,confirmedNextDay,type NextDayStatus} from '@/modules/order/shipping-types';
import {watch} from '@/modules/analytics/errors';
import { api,json,body,originCheck,rate,AppError } from "@/modules/order/order-server";
import { searchDestinations,shippingQuote,shippingQuotes } from "@/modules/order/checkout-shipping";
import { catalogQuote } from "@/modules/order/catalog-bridge";
import { orderShippingGrams } from "@/modules/order/order-items";
export const POST=(r:Request)=>watch(r,'shipping_api_error',()=>api(async()=>{
 originCheck(r);const v=await body(r);let country;try{country=shippingCountry(v.country)}catch(e){throw new AppError(400,(e as Error).message)}
 const options=v.optionsVersion===1;if(v.optionsVersion!==undefined&&!options)throw new AppError(400,'Pilihan pengiriman tidak valid.');
 if(country==='MY'&&v.action==='search')throw new AppError(400,'Alamat Malaysia diisi langsung tanpa pencarian wilayah Indonesia.');
 if(v.action==="search"){await rate(r,"shipping_search",80);return json({locations:await searchDestinations(v.query,'jnt',options)});}
 if(v.action==="quote"||v.action==="rates"){
  await rate(r,"shipping_quote",30);
  const linked=v.catalogToken?await catalogQuote(v.catalogToken):null;
  const quantity=linked?linked.lines.reduce((sum,line)=>sum+line.quantity,0):v.quantity;
  let grams:number;try{grams=orderShippingGrams(quantity)}catch(e){throw new AppError(400,(e as Error).message)}
  if(country==='MY'){if(linked?.orderType==='reserve')throw new AppError(409,'Reserve/DP belum tersedia untuk Malaysia.');const quote=await malaysiaFlatQuote(grams);return json(v.action==='rates'?{quotes:[quote]}:quote);}
  const policy=await checkoutProtectionConfig(r,linked?.id);
  if(options){
   const reward=policy.enabled?await previewRewards(r,linked?{context:'checkout',catalogToken:v.catalogToken,choice:v.rewardChoice}:{context:'manual',itemAmount:v.itemAmount,choice:v.rewardChoice},linked??undefined):null;
   const value=reward?.protectionSubtotal??reward?.subtotal??0;
   const available=(await shippingQuotes(v.destinationId,grams,'jnt',undefined,true)).filter(q=>regularJnt(q.service)||confirmedNextDay(q));
   if(!available.length)throw new AppError(503,'Layanan pengiriman belum tersedia untuk tujuan ini. Coba lagi.');
   const hadNextDay=available.some(confirmedNextDay);
   const quotes=policy.enabled?await protectShippingQuotes(available,value,policy,true):available;
   const nextDay:NextDayStatus=quotes.some(confirmedNextDay)?'available':hadNextDay?'protection_unavailable':'unavailable';
   return json(v.action==='rates'?{quotes,options:{nextDay}}:quotes.find(q=>regularJnt(q.service))||quotes[0]);
  }
  if(!policy.enabled)return json(v.action==='rates'?{quotes:await shippingQuotes(v.destinationId,grams)}:await shippingQuote(v.destinationId,grams));
  const reward=await previewRewards(r,linked?{context:'checkout',catalogToken:v.catalogToken,choice:v.rewardChoice}:{context:'manual',itemAmount:v.itemAmount,choice:v.rewardChoice},linked??undefined);
  const value=reward.protectionSubtotal??reward.subtotal;
  let quotes;try{quotes=await protectShippingQuotes(await shippingQuotes(v.destinationId,grams,'jnt',{declaredValue:value,policyVersion:policy.version}),value,policy)}catch(e){if(e instanceof AppError&&e.status>=500)throw new AppError(503,'Total pengiriman terlindungi belum dapat dihitung. Coba lagi atau hubungi ELITE.VTG.');throw e;}
  return json(v.action==='rates'?{quotes}:quotes.find(q=>regularJnt(q.service))||quotes[0]);
 }
 throw new AppError(400,"Permintaan ongkir tidak valid.");
}));

export const runtime="nodejs";
export const dynamic="force-dynamic";
