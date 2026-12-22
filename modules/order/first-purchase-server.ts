import {REUSED_CHECKOUT_MESSAGE} from './checkout-reuse';
import {CAMPAIGN_ID,campaignOffers,storedCampaignSnapshot} from './campaign';
import {campaignContext,saveCampaignClaim,storedCampaignQuote,assertExpectedCampaign,persistCampaignSnapshot} from './campaign-server';
import {protectionFields} from './shipping-protection';
import {legacyProtection,protectionGoodsValue,type ProtectionConfig,type ProtectionFields} from './shipping-protection-types';
import {shippingPayable,type ShippingQuote} from './shipping-types';
import {activeColorSql,colorPriceSql} from '@/modules/catalog/color-variants';
import {reservedQuantitySql} from '@/modules/catalog/reserve-inventory';
import type {Transaction,InValue} from '@libsql/client';
import {db,AppError,random,hash,publicOrder,json} from './order-server';
import type {Order} from './order-types';
import {currentCustomer} from '@/modules/catalog/customers';
import {type PurchasePromotion} from './first-purchase';
import {FIRST_REWARD_ID,rewardChoice} from './rewards';
import {rewardRules,rewardLines,priceRewards} from './rewards-server';
import {orderingLocked,scheduleLabel} from '@/modules/catalog/product-schedule';
import type {CheckoutLine} from '@/modules/catalog/checkout';

// A write transaction serializes eligibility, the invoice, and its single-use claim.
async function expireUnpaidClaim(tx:Transaction,customerId:string) {
 await tx.execute({sql:"UPDATE orders SET status='expired',payment_state='expired',reservation_status=CASE WHEN order_type='reserve' THEN 'EXPIRED' ELSE reservation_status END WHERE customer_id=? AND status='awaiting_proof' AND proof_key IS NULL AND created_at<? AND id IN (SELECT order_id FROM first_purchase_discounts WHERE redeemed_at IS NULL)",args:[customerId,Date.now()-7*86400000]});
 await tx.execute({sql:"DELETE FROM first_purchase_discounts WHERE customer_id=? AND redeemed_at IS NULL AND order_id IN (SELECT id FROM orders WHERE status IN ('expired','cancelled') AND proof_key IS NULL)",args:[customerId]});
 await tx.execute({sql:"UPDATE orders SET status='expired',payment_state='expired',reservation_status=CASE WHEN order_type='reserve' THEN 'EXPIRED' ELSE reservation_status END WHERE customer_id=? AND status='awaiting_proof' AND proof_key IS NULL AND created_at<? AND id IN (SELECT order_id FROM purchase_voucher_claims WHERE redeemed_at IS NULL)",args:[customerId,Date.now()-7*86400000]});
 await tx.execute({sql:"DELETE FROM purchase_voucher_claims WHERE customer_id=? AND redeemed_at IS NULL AND order_id IN (SELECT id FROM orders WHERE status IN ('expired','cancelled') AND proof_key IS NULL)",args:[customerId]});
}
async function promotion(tx:Transaction,customerId:string):Promise<PurchasePromotion> {
 const claim=(await tx.execute({sql:`SELECT c.order_id,c.redeemed_at,o.order_type,o.proof_key IS NOT NULL AS has_proof
  FROM first_purchase_discounts c JOIN orders o ON o.id=c.order_id WHERE c.customer_id=?`,args:[customerId]})).rows[0];
 if(claim?.redeemed_at!=null)return {state:'redeemed',percent:5};
 const confirmed=(await tx.execute({sql:"SELECT id FROM orders WHERE customer_id=? AND (confirmed_at IS NOT NULL OR payment_state='payment_confirmed') LIMIT 1",args:[customerId]})).rows[0];
 if(confirmed)return {state:'ineligible',percent:5};
 return claim?{state:'reserved',percent:5,orderId:String(claim.order_id),orderType:claim.order_type==='reserve'?'reserve':'normal',hasProof:Boolean(claim.has_proof)}:{state:'available',percent:5};
}
export async function purchasePromotion(cookie:string|null,knownCustomer?:Awaited<ReturnType<typeof currentCustomer>>):Promise<PurchasePromotion> {
 const customer=knownCustomer===undefined?await currentCustomer(cookie):knownCustomer;if(!customer)return {state:'guest',percent:5};
 const tx=await db().client.transaction('write');
 try{await expireUnpaidClaim(tx,customer.id);const result=await promotion(tx,customer.id);await tx.commit();return result;}finally{tx.close();}
}
export async function purchaseRewardInTransaction(
 tx:Transaction,customer:{id:string}|null,orderId:string,subtotal:number,lines:CheckoutLine[]|undefined,
 choice:string,blockReservedFirst=true,phone?:string,shipping?:ShippingQuote
){
 let state:PurchasePromotion={state:'guest',percent:5};
 if(customer){
  await expireUnpaidClaim(tx,customer.id);
  state=await promotion(tx,customer.id);
  if(blockReservedFirst&&state.state==='reserved'&&state.orderId!==orderId&&(choice==='auto'||choice===FIRST_REWARD_ID)&&!await campaignContext(tx,customer.id,phone,orderId))throw new AppError(409,'Diskon 5% sudah ada pada invoice yang belum selesai. Klik “Lanjutkan pesanan diskon”, atau batalkan invoice itu jika belum dibayar.');
 }
 const pricedLines=lines?await rewardLines(tx,lines):[{productId:null,category:null,amount:subtotal}],rules=customer?await rewardRules(tx,customer.id,state,orderId):[];
 const campaign=await campaignContext(tx,customer?.id??null,phone,orderId);
 const quote=campaign?campaignOffers(pricedLines,rules,campaign.eligible,campaign.excluded,!!customer,campaign.config,campaign.included,shipping,campaign.remaining):priceRewards(pricedLines,rules,choice,!!customer);
 if(pricedLines.reduce((sum,l)=>sum+l.amount,0)!==subtotal)throw new AppError(409,'Harga barang berubah. Pilih kembali barang dari katalog.');
 return quote;
}

export async function releasePurchaseRewardClaim(tx:Transaction,orderId:string){
 await tx.execute({sql:'DELETE FROM first_purchase_discounts WHERE order_id=? AND redeemed_at IS NULL',args:[orderId]});
 await tx.execute({sql:'DELETE FROM purchase_voucher_claims WHERE order_id=? AND redeemed_at IS NULL',args:[orderId]});
}

export async function savePurchaseRewardClaim(tx:Transaction,orderId:string,customerId:string|null,voucherId:string|null){
 await releasePurchaseRewardClaim(tx,orderId);
 if(voucherId&&(await tx.execute({sql:'SELECT id FROM website_campaigns WHERE id=?',args:[voucherId]})).rows[0]){const order=(await tx.execute({sql:'SELECT id,phone,customer_id FROM orders WHERE id=?',args:[orderId]})).rows[0];if(!order)throw new AppError(409,'Invoice belum tersedia.');await saveCampaignClaim(tx,order as unknown as Order,voucherId);return;}
 if(!customerId||!voucherId)return;
 if(voucherId===FIRST_REWARD_ID){
  await tx.execute({sql:'INSERT INTO first_purchase_discounts(customer_id,order_id) VALUES(?,?)',args:[customerId,orderId]});
 }else{
  await tx.execute({sql:'INSERT INTO purchase_voucher_claims(voucher_id,order_id,customer_id,reserved_at) VALUES(?,?,?,?)',args:[voucherId,orderId,customerId,Date.now()]});
 }
}
export type DiscountPricing={customerId:string|null;subtotal:number;discount:number;net:number;voucherId:string|null;voucherLabel:string|null} & ProtectionFields & {shippingFinal:number;shippingOriginal:number;shippingDiscount:number;campaignSnapshot:string|null};
export async function persistPurchase(request:Request,existing:Order|null,orderId:string,subtotal:number,lines:CheckoutLine[]|undefined,statement:(pricing:DiscountPricing)=>{sql:string;args:InValue[]},selectedReward?:unknown,protection?:{quote:ShippingQuote;policy:ProtectionConfig;checkoutId?:string},expectedReward?:{discount:number;voucherId:string},phone?:string,expectedCampaign?:unknown,newCatalogInvoice=false) {
 const customer=await currentCustomer(request.headers.get('cookie'));
 let choice:string;try{choice=rewardChoice(selectedReward)}catch{throw new AppError(400,'Pilihan reward tidak valid.')}
 if(existing?.discount_amount&&existing.customer_id!== (customer?.id??null))throw new AppError(409,'Masuk kembali ke akun yang digunakan untuk invoice diskon ini sebelum mengubahnya.');
 const tx=await db().client.transaction('write');
 try{
  // A selection remains attached to its original invoice, including after cancellation.
  // Recheck under the write lock before pricing or reward claims can change any rows.
  if(protection?.checkoutId){
   const used=(await tx.execute({sql:'SELECT id FROM orders WHERE catalog_checkout_id=? AND id!=? LIMIT 1',args:[protection.checkoutId,orderId]})).rows[0];
   if(used)throw new AppError(409,REUSED_CHECKOUT_MESSAGE);
  }
  // Recheck stock, price and release time under the same lock as invoice creation.
  for(const line of lines??[]){
   const row=(await tx.execute({sql:`SELECT p.status,p.orderable_at,p.price,${colorPriceSql('g','p')} AS group_price,g.qty-${reservedQuantitySql('g')} AS qty FROM products p JOIN size_groups g ON g.product_id=p.id WHERE p.id=? AND g.id=? AND ${activeColorSql('g','p')}`,args:[line.productId,line.groupId]})).rows[0];
   if(!row||row.status!=='published'||Number(row.qty)<line.quantity||Number(row.group_price??row.price)!==line.unitPrice)throw new AppError(409,'Stok atau harga berubah. Pilih kembali di katalog.');
   if(orderingLocked({orderableAt:row.orderable_at as string|null}))throw new AppError(409,'Pemesanan dibuka '+scheduleLabel(String(row.orderable_at))+'.');
  }
  if(existing&&(existing.discount_voucher_id===CAMPAIGN_ID||storedCampaignSnapshot(existing))&&phone!==existing.phone)throw new AppError(409,'Nomor WhatsApp invoice promo sudah tersimpan. Hubungi ELITE jika perlu koreksi.');
  if(existing&&(existing.discount_voucher_id===CAMPAIGN_ID||storedCampaignSnapshot(existing))&&JSON.stringify(lines??[])!==existing.catalog_items_json)throw new AppError(409,'Pilihan invoice promo sudah tersimpan. Batalkan invoice yang belum dibayar untuk mengganti barang.');
  // A different basket may use other eligible benefits; the previous invoice keeps its claims.
  // Explicitly requesting the already-held first reward still fails.
  const quote=existing&&(existing.discount_voucher_id===CAMPAIGN_ID||storedCampaignSnapshot(existing))?storedCampaignQuote(existing,!!customer,protection?.quote):await purchaseRewardInTransaction(tx,customer,orderId,subtotal,lines,choice,!(newCatalogInvoice&&choice==='auto'),phone,protection?.quote);
  assertExpectedCampaign(quote,expectedCampaign);
  if(expectedReward&&(quote.discount!==expectedReward.discount||quote.selected?.id!==expectedReward.voucherId)){
   throw new AppError(409,'Diskon berubah. Pastikan Anda masuk dengan akun yang sama, lalu periksa ringkasan sebelum melanjutkan.');
  }
  const protectedPrice=protection?protectionFields(protection.quote,protectionGoodsValue(quote.protectionSubtotal??quote.subtotal,quote.net,protection.quote.protection?.valueBasis),protection.policy,existing):legacyProtection;
  const pricing:DiscountPricing={...protectedPrice,shippingFinal:quote.shipping?.final??(protection?shippingPayable(protection.quote):0),shippingOriginal:quote.shipping?.original??(protection?shippingPayable(protection.quote):0),shippingDiscount:quote.shipping?.discount??0,campaignSnapshot:existing?.campaign_snapshot??null,customerId:customer?.id??null,subtotal:quote.subtotal,discount:quote.discount,net:quote.net,voucherId:quote.selected?.id??null,voucherLabel:quote.selected?.label??null};
  const saved=await tx.execute(statement(pricing));
  if(saved.rowsAffected!==1)throw new AppError(409,'Pesanan berubah dari tab lain. Muat ulang halaman sebelum melanjutkan.');
  if(protection){pricing.campaignSnapshot=await persistCampaignSnapshot(tx,orderId,quote,protection.quote,pricing.shipping_protection_fee??0,existing);if(pricing.campaignSnapshot)await tx.execute({sql:'UPDATE orders SET campaign_snapshot=? WHERE id=?',args:[pricing.campaignSnapshot,orderId]});}
  await savePurchaseRewardClaim(tx,orderId,pricing.customerId,pricing.voucherId);
  await tx.commit();return pricing;
 }catch(error){await tx.rollback();throw error;}finally{tx.close();}
}
export async function abandonPurchase(order:Order) {
 await db().batch([
  db().prepare("UPDATE orders SET status='cancelled',payment_state='cancelled' WHERE id=? AND session_hash=? AND status='awaiting_proof' AND proof_key IS NULL").bind(order.id,order.session_hash),
  db().prepare("DELETE FROM first_purchase_discounts WHERE order_id=? AND redeemed_at IS NULL AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status='cancelled' AND proof_key IS NULL)").bind(order.id,order.id),
  db().prepare("DELETE FROM purchase_voucher_claims WHERE order_id=? AND redeemed_at IS NULL AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status='cancelled' AND proof_key IS NULL)").bind(order.id,order.id),
 ]);
}
export async function resumeFirstPurchase(request:Request) {
 const customer=await currentCustomer(request.headers.get('cookie'));if(!customer)throw new AppError(401,'Masuk ke akun pelanggan terlebih dahulu.');
 const token=random(),sessionHash=await hash(token),state=await purchasePromotion(request.headers.get('cookie'));
 if(state.state!=='reserved')throw new AppError(404,'Tidak ada invoice diskon yang menunggu diselesaikan.');
 const order=await db().prepare("UPDATE orders SET session_hash=? WHERE id=? AND customer_id=? AND status IN ('awaiting_proof','submitted') AND EXISTS (SELECT 1 FROM first_purchase_discounts WHERE customer_id=? AND order_id=orders.id AND redeemed_at IS NULL) RETURNING *").bind(sessionHash,state.orderId,customer.id,customer.id).first<Order>();
 if(!order)throw new AppError(409,'Invoice berubah. Muat ulang halaman.');
 return json(publicOrder(order),200,{'Set-Cookie':orderSessionCookie(request,token)});
}
export function orderSessionCookie(request:Request,token:string) {
 return `elite_order=${token}; Path=/; HttpOnly; ${new URL(request.url).protocol==='https:'?'Secure; ':''}SameSite=Strict; Max-Age=604800`;
}
