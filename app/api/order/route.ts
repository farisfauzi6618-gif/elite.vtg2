import {REUSED_CHECKOUT_MESSAGE} from '@/modules/order/checkout-reuse';
import {PAYMENT_SESSION_LIFETIME} from '@/modules/order/customer-orders';
import {bindMalaysiaAddress} from '@/modules/order/malaysia-server';
import {MALAYSIA_MAX_ITEMS,MALAYSIA_PARCEL_NOTICE,shippingCountry,malaysiaAddress,malaysiaStreet} from '@/modules/order/malaysia-types';
import {checkoutOrderSubmitted} from '@/modules/analytics/checkout-flow';
import {submitOrderOnce} from '@/modules/order/order-submission';
import {protectionConfig,protectedOrderTotal} from '@/modules/order/shipping-protection';
import {createReserveOrder,publicReserveOrder,sweepReserveExpiry,cancelReserve} from '@/modules/order/reserve-server';
import {attachOrder,observe} from '@/modules/analytics/server';
import {watch} from '@/modules/analytics/errors';
import { api,json,body,validateOrder,originCheck,settings,ready,AppError,rate,db,random,hash,myOrder,publicOrder,session } from "@/modules/order/order-server";
import { catalogQuote,catalogItems } from "@/modules/order/catalog-bridge";
import { shippingPayable } from "@/modules/order/shipping-types";
import { loadQuote } from "@/modules/order/checkout-shipping";
import { orderShippingGrams } from "@/modules/order/order-items";
import { paymentConfig,paymentAvailable } from "@/modules/order/payment-config";
import { isPaymentMethod,storedPaymentMethod } from "@/modules/order/payment-types";
import {persistPurchase,abandonPurchase,orderSessionCookie} from '@/modules/order/first-purchase-server';
export const GET=(r:Request)=>api(async()=>{await sweepReserveExpiry();return json(await publicReserveOrder(await myOrder(r)))});
export const POST=(r:Request)=>watch(r,'checkout_error',()=>api(async()=>{
 originCheck(r);await rate(r,"order",12);const raw=await body(r);if(Object.keys(raw).some(k=>!allowedOrderFields.has(k)))throw new AppError(400,"Formulir memuat nilai yang tidak boleh diubah. Muat ulang halaman.");return submitOrderOnce(r,raw,async attempt=>{const linked=raw.catalogToken?await catalogQuote(raw.catalogToken):null;
 let country:'ID'|'MY',myAddress;try{country=shippingCountry(raw.country);myAddress=country==='MY'?malaysiaAddress(raw.malaysiaAddress):null}catch(e){throw new AppError(400,(e as Error).message)}
 if(country==='MY'&&linked?.orderType==='reserve')throw new AppError(409,'Reserve/DP belum tersedia untuk Malaysia.');
 const input=myAddress?{...raw,address:malaysiaStreet(myAddress),postcode:myAddress.postcode}:raw;
 const v=validateOrder(linked?{...input,...catalogItems(linked)}:input,linked?1:1000,country),savedQuote=await loadQuote(raw.quoteId,v.postcode,raw.shippingPayment);
 const quote=country==='MY'&&myAddress&&savedQuote.country==='MY'&&savedQuote.malaysia?.addressMode==='manual'?bindMalaysiaAddress(savedQuote,myAddress):savedQuote,shippingAmount=shippingPayable(quote);
 if(country==='MY'&&v.quantity>MALAYSIA_MAX_ITEMS)throw new AppError(400,MALAYSIA_PARCEL_NOTICE);
 if((quote.country??'ID')!==country||country==='MY'&&JSON.stringify(quote.malaysia?.address)!==JSON.stringify(myAddress))throw new AppError(409,'Negara atau alamat berubah. Cek ulang ongkir sebelum melanjutkan.');
 if(quote.grams!==orderShippingGrams(v.quantity))throw new AppError(409,"Jumlah barang berubah. Perbarui ongkir sesuai berat paket sebelum melanjutkan.");
 if(linked){
  const used=await db().prepare("SELECT session_hash,status,proof_key,order_type,created_at FROM orders WHERE catalog_checkout_id=?").bind(linked.id).first<{session_hash:string;status:string;proof_key:string|null;order_type:string|null;created_at:number}>();
  if(used&&(!session(r)||used.session_hash!==await hash(session(r)!)||(used.order_type??'normal')==='normal'&&(used.status!=='awaiting_proof'||!!used.proof_key||used.created_at<=Date.now()-PAYMENT_SESSION_LIFETIME)))throw new AppError(409,REUSED_CHECKOUT_MESSAGE);
 }
 const total=v.itemAmount+shippingAmount;if(total>10000000)throw new AppError(400,"Total pembayaran maksimal Rp10.000.000.");
 const payment=await paymentConfig();if(!await ready(await settings(),payment))throw new AppError(409,"Pembayaran belum tersedia. Hubungi ELITE.VTG.");
 if(linked?.orderType==='reserve'&&Object.hasOwn(raw,'expectedOrderReward'))throw new AppError(400,'Periksa kembali ringkasan diskon Reserve.');
 if(linked?.orderType==='reserve')return createReserveOrder(r,v,linked,quote,raw.depositAmount,payment.defaultMethod!,String(raw.catalogToken),raw.rewardChoice??'auto',raw.expectedReserveDiscount,raw.expectedReserveVoucher,raw.expectedCampaign);
 if(['depositAmount','expectedReserveDiscount','expectedReserveVoucher'].some(key=>Object.hasOwn(raw,key)))throw new AppError(400,'Deposit hanya tersedia pada Reserve Order.');
 if(raw.paymentMethod!==undefined&&(!isPaymentMethod(raw.paymentMethod)||!paymentAvailable(payment,raw.paymentMethod)))throw new AppError(409,'Pilih metode pembayaran yang tersedia sebelum mengonfirmasi pesanan.');
 let expectedReward:{discount:number;voucherId:string}|undefined;
 if(Object.hasOwn(raw,'expectedOrderReward')){
  const expected=raw.expectedOrderReward;
  const invalidSummary='Ringkasan diskon tidak valid. Muat ulang checkout.';
  if(!expected||typeof expected!=='object'||Array.isArray(expected)||Object.keys(expected).length!==2){
   throw new AppError(400,invalidSummary);
  }
  const {discount,voucherId}=expected as Record<string,unknown>;
  if(typeof discount!=='number'||!Number.isSafeInteger(discount)||discount<1||
   typeof voucherId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(voucherId)){
   throw new AppError(400,invalidSummary);
  }
  expectedReward={discount,voucherId};
 }
 if(country==='MY'&&(raw.paymentMethod!==undefined&&raw.paymentMethod!=='qris_dana'||!payment.qris))throw new AppError(409,'Touch n go Via QRIS sedang tidak tersedia.');
 const chosenMethod=country==='MY'?'qris_dana':isPaymentMethod(raw.paymentMethod)?raw.paymentMethod:payment.defaultMethod;
 const protectionPolicy=await protectionConfig();
 const values={name:v.name,phone:v.phone,address:v.address,postcode:v.postcode,item:v.item,quantity:v.quantity,items:v.items,shipping_amount:shippingAmount,quote,catalog_checkout_id:linked?.id||null,catalog_token:linked?String(raw.catalogToken):null,stock_sync_state:linked?"pending":"unlinked"};
 let newCatalogInvoice=false;
 try{const existing=await myOrder(r);newCatalogInvoice=!!linked&&existing.catalog_checkout_id!==linked.id;
 if(!newCatalogInvoice){if(existing.order_type==="reserve")throw new AppError(409,"Kembali ke katalog untuk memulai pesanan baru.");
 if(existing.status==="awaiting_proof"){
 const prior=existing.quote??(existing.shipping_json?JSON.parse(existing.shipping_json):null);
 if((prior?.country??'ID')!==country)throw new AppError(409,'Negara invoice sudah tersimpan. Batalkan invoice yang belum dibayar untuk mengganti negara.');
 if(country==='MY'&&(prior?.malaysia?.rateIdr!==quote.malaysia?.rateIdr||prior?.malaysia?.feeMyrSen!==quote.malaysia?.feeMyrSen))throw new AppError(409,'Kurs invoice sudah dikunci. Gunakan invoice tersimpan atau mulai pesanan baru.');
 const pricing=await persistPurchase(r,existing,existing.id,v.itemAmount,linked?.lines,p=>({sql:"UPDATE orders SET name=?,phone=?,address=?,postcode=?,item=?,quantity=?,items_json=?,total=?,item_amount=?,shipping_amount=?,shipping_json=?,catalog_checkout_id=?,catalog_token=?,catalog_items_json=?,stock_sync_state=?,stock_sync_error=NULL,customer_id=?,item_subtotal=?,discount_amount=?,discount_voucher_id=?,discount_label=?,shipping_protection_fee=?,declared_shipping_value=?,shipping_protection_source=?,payment_method=?,checkout_request_hash=?,checkout_request_fingerprint=? WHERE id=? AND session_hash=? AND status='awaiting_proof' AND proof_key IS NULL",args:[v.name,v.phone,v.address,v.postcode,v.item,v.quantity,JSON.stringify(v.items),protectedOrderTotal(p.net,p.shippingFinal,p.shipping_protection_fee),p.net,p.shippingFinal,JSON.stringify(quote),linked?.id||null,linked?String(raw.catalogToken):null,linked?JSON.stringify(linked.lines):null,linked?"pending":"unlinked",p.customerId,p.subtotal,p.discount,p.voucherId,p.voucherLabel,p.shipping_protection_fee,p.declared_shipping_value,p.shipping_protection_source,raw.paymentMethod===undefined?storedPaymentMethod(existing.payment_method):chosenMethod,attempt?.hash??null,attempt?.fingerprint??null,existing.id,existing.session_hash!]}),raw.rewardChoice,{quote,policy:protectionPolicy,checkoutId:linked?.id},expectedReward,v.phone,raw.expectedCampaign);
 await observe(async()=>{await attachOrder(r,existing.id);await checkoutOrderSubmitted(r,existing.id)});
 return json({...publicOrder(existing),...values,shipping_amount:pricing.shippingFinal,campaign:pricing.campaignSnapshot?JSON.parse(pricing.campaignSnapshot):null,payment_method:raw.paymentMethod===undefined?storedPaymentMethod(existing.payment_method):chosenMethod,item_amount:pricing.net,item_subtotal:pricing.subtotal,discount_amount:pricing.discount,discount_voucher_id:pricing.voucherId,discount_label:pricing.voucherLabel,shipping_protection_fee:pricing.shipping_protection_fee,declared_shipping_value:pricing.declared_shipping_value,shipping_protection_source:pricing.shipping_protection_source,total:protectedOrderTotal(pricing.net,pricing.shippingFinal,pricing.shipping_protection_fee)});
 }if(session(r))throw new AppError(409,"Pesanan sebelumnya telah dikirim. Kembali ke katalog untuk memilih barang berikutnya.");}}catch(e){if(!(e instanceof AppError)||e.status!==404)throw e;}
 const token=attempt?.token??random(),now=Date.now(),id="EV-"+new Date(now).toISOString().slice(2,10).replaceAll("-","")+"-"+crypto.randomUUID().slice(0,8).toUpperCase();
 const sessionHash=await hash(token);
 const pricing=await persistPurchase(r,null,id,v.itemAmount,linked?.lines,p=>({sql:"INSERT INTO orders(id,session_hash,created_at,name,phone,address,postcode,item,quantity,items_json,total,item_amount,shipping_amount,shipping_json,catalog_checkout_id,catalog_token,catalog_items_json,stock_sync_state,payment_method,customer_id,item_subtotal,discount_amount,discount_voucher_id,discount_label,shipping_protection_fee,declared_shipping_value,shipping_protection_source,checkout_request_hash,checkout_request_fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",args:[id,sessionHash,now,v.name,v.phone,v.address,v.postcode,v.item,v.quantity,JSON.stringify(v.items),protectedOrderTotal(p.net,p.shippingFinal,p.shipping_protection_fee),p.net,p.shippingFinal,JSON.stringify(quote),linked?.id||null,linked?String(raw.catalogToken):null,linked?JSON.stringify(linked.lines):null,linked?"pending":"unlinked",chosenMethod,p.customerId,p.subtotal,p.discount,p.voucherId,p.voucherLabel,p.shipping_protection_fee,p.declared_shipping_value,p.shipping_protection_source,attempt?.hash??null,attempt?.fingerprint??null]}),raw.rewardChoice,{quote,policy:protectionPolicy,checkoutId:linked?.id},expectedReward,v.phone,raw.expectedCampaign,newCatalogInvoice);
 await observe(async()=>{await attachOrder(r,id);await checkoutOrderSubmitted(r,id)});
 return json({id,created_at:now,...values,shipping_amount:pricing.shippingFinal,campaign:pricing.campaignSnapshot?JSON.parse(pricing.campaignSnapshot):null,item_amount:pricing.net,item_subtotal:pricing.subtotal,discount_amount:pricing.discount,discount_voucher_id:pricing.voucherId,discount_label:pricing.voucherLabel,shipping_protection_fee:pricing.shipping_protection_fee,declared_shipping_value:pricing.declared_shipping_value,shipping_protection_source:pricing.shipping_protection_source,total:protectedOrderTotal(pricing.net,pricing.shippingFinal,pricing.shipping_protection_fee),payment_method:chosenMethod,payment_state:"awaiting_proof",status:"awaiting_proof",notify_status:"pending"},201,{"Set-Cookie":orderSessionCookie(r,token)});
 });
}));
export const DELETE=(r:Request)=>api(async()=>{originCheck(r);try{const order=await myOrder(r);if(order.order_type==='reserve'){if(order.reservation_status==='AWAITING_DEPOSIT'&&!order.proof_key)await cancelReserve(order.id,'guest-discard');}else await abandonPurchase(order);}catch(e){if(!(e instanceof AppError)||e.status!==404)throw e;}return json({ok:true},200,{"Set-Cookie":"elite_order=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"});});

const allowedOrderFields=new Set(["country","malaysiaAddress","name","phone","address","postcode","item","items","quantity","itemAmount","quoteId","consent","catalogToken","grams","rewardChoice","expectedReserveDiscount","expectedReserveVoucher","expectedOrderReward","expectedCampaign","depositAmount","shippingPayment","paymentMethod"]);
export const PATCH=(r:Request)=>api(async()=>{
 originCheck(r);const o=await myOrder(r),raw=await body(r);if(o.order_type==='reserve')throw new AppError(409,'Ubah metode melalui panel pembayaran Reserve.');
 if(Object.keys(raw).length!==1||!isPaymentMethod(raw.paymentMethod))throw new AppError(400,"Pilih metode pembayaran yang tersedia. Nominal dan tujuan pembayaran tidak boleh diubah.");
 const method=raw.paymentMethod;
 if(o.quote?.country==='MY'||o.shipping_json&&JSON.parse(o.shipping_json).country==='MY'){if(method!=='qris_dana')throw new AppError(400,'Pesanan Malaysia menggunakan Touch n go Via QRIS.');}
 if(o.status!=="awaiting_proof"||o.proof_key)throw new AppError(409,"Metode pembayaran tidak dapat diganti setelah bukti dikirim.");
 if(!paymentAvailable(await paymentConfig(),method))throw new AppError(409,"Metode pembayaran ini sedang tidak tersedia. Hubungi ELITE.VTG.");
 const changed=await db().prepare("UPDATE orders SET payment_method=? WHERE id=? AND session_hash=? AND status='awaiting_proof' AND proof_key IS NULL AND payment_method=? RETURNING *").bind(method,o.id,o.session_hash,storedPaymentMethod(o.payment_method)).first<import("@/modules/order/order-types").Order>();
 if(!changed)throw new AppError(409,"Pesanan berubah dari tab lain. Muat ulang halaman sebelum membayar.");
 return json(publicOrder(changed));
});

export const runtime="nodejs";
export const dynamic="force-dynamic";
