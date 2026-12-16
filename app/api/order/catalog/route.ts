import {withReadyProductMedia} from '@/modules/catalog/ready-product-media';
import {purchasePromotion} from '@/modules/order/first-purchase-server';
import {previewRewards} from '@/modules/order/rewards-server';
import { api,json,rate } from '@/modules/order/order-server';
import { catalogQuote } from '@/modules/order/catalog-bridge';
export const GET=(request:Request)=>api(async()=>{
 await rate(request,'catalog-quote',60);
 const token=new URL(request.url).searchParams.get('token'),quote=await catalogQuote(token);
 // Ready-media lookup overlaps the existing promotion work; it never generates
 // images or participates in authoritative price/stock/voucher checks.
 const previews=quote.preview?withReadyProductMedia(quote.preview):Promise.resolve(undefined);
 if(quote.orderType==='reserve')return json({...quote,preview:await previews,discountAmount:0});
 const promotion=await purchasePromotion(request.headers.get('cookie')),reward=await previewRewards(request,{context:'checkout',catalogToken:token});
 return json({...quote,preview:await previews,promotion,discountAmount:reward.discount,reward});
});

export const runtime="nodejs";
export const dynamic="force-dynamic";
