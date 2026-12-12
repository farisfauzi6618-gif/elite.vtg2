import {db,AppError} from './order-server';
import {CAMPAIGN_ID} from './campaign';
import {campaignConfig} from './campaign-server';
export async function campaignAdmin(query:string){
 const c=await campaignConfig();if(!c)throw new AppError(503,'Migrasi campaign belum tersedia. Periksa ledger/checksum sebelum aktivasi.');
 const excluded=(await db().prepare('SELECT product_id FROM website_campaign_exclusions WHERE campaign_id=?').bind(CAMPAIGN_ID).all<{product_id:string}>()).results.map(r=>r.product_id);
 const pattern='%'+query.slice(0,80).replace(/[\\%_]/g,'\\$&')+'%';
 const products=(await db().prepare(`SELECT p.id,p.name,p.public_code,p.public_number,p.photo_key,p.price,
  (SELECT MAX(v.unit_cost+v.additional_cost) FROM finance_lots l JOIN finance_lot_versions v ON v.lot_id=l.id WHERE l.product_id=p.id AND v.revision=(SELECT MAX(v2.revision) FROM finance_lot_versions v2 WHERE v2.lot_id=l.id)) AS recorded_cost
  FROM products p WHERE p.deleted_at IS NULL AND p.status='published' AND EXISTS(SELECT 1 FROM size_groups g WHERE g.product_id=p.id AND g.qty>0) AND (p.name LIKE ? ESCAPE '\\' OR p.public_code LIKE ? ESCAPE '\\' OR CAST(p.public_number AS TEXT) LIKE ? ESCAPE '\\') ORDER BY p.name,p.id LIMIT 100`).bind(pattern,pattern,pattern).all()).results;
 const metrics=await db().prepare(`SELECT COUNT(*) AS invoices,
  COALESCE(SUM(CASE WHEN confirmed_at IS NOT NULL AND payment_state='payment_confirmed' THEN 1 ELSE 0 END),0) AS verified_orders,
  COALESCE(SUM(CASE WHEN confirmed_at IS NOT NULL AND payment_state='payment_confirmed' THEN item_amount ELSE 0 END),0) AS net_goods_revenue,
  COALESCE(SUM(CASE WHEN confirmed_at IS NOT NULL AND payment_state='payment_confirmed' THEN discount_amount ELSE 0 END),0) AS verified_discount,
  COALESCE(SUM(CASE WHEN confirmed_at IS NOT NULL AND payment_state='payment_confirmed' THEN quantity ELSE 0 END),0) AS verified_units,
  COALESCE(SUM(CASE WHEN order_type='reserve' AND reservation_started_at IS NOT NULL AND payment_state!='payment_confirmed' THEN 1 ELSE 0 END),0) AS deposits_confirmed
  FROM orders WHERE discount_voucher_id=?`).bind(CAMPAIGN_ID).first();
 const orders=(await db().prepare('SELECT id,created_at,order_type,reservation_status,status,payment_state,confirmed_at,item_subtotal,discount_amount,item_amount FROM orders WHERE discount_voucher_id=? ORDER BY created_at DESC LIMIT 50').bind(CAMPAIGN_ID).all()).results;
 return {config:c,excluded,products,metrics,orders};
}
export async function saveCampaignSettings(input:unknown,actor:string){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError(400,'Pengaturan tidak valid.');
 const v=input as Record<string,unknown>;
 if(Object.keys(v).some(k=>!['enabled','startsAt','endsAt','revision','excluded'].includes(k))||typeof v.enabled!=='boolean'||!Number.isSafeInteger(v.startsAt)||!Number.isSafeInteger(v.endsAt)||!Number.isSafeInteger(v.revision)||Number(v.startsAt)<0||Number(v.endsAt)<=Number(v.startsAt)||Number(v.endsAt)-Number(v.startsAt)>366*86400000||!Array.isArray(v.excluded)||v.excluded.length>5000||v.excluded.some(id=>typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id)))throw new AppError(400,'Periksa periode WIB dan daftar pengecualian.');
 const excluded=[...new Set(v.excluded as string[])],tx=await db().client.transaction('write');
 try{
  const saved=await tx.execute({sql:'UPDATE website_campaigns SET enabled=?,starts_at=?,ends_at=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=? AND revision=?',args:[Number(v.enabled),Number(v.startsAt),Number(v.endsAt),Date.now(),actor,CAMPAIGN_ID,Number(v.revision)]});
  if(saved.rowsAffected!==1)throw new AppError(409,'Pengaturan berubah dari perangkat lain. Muat ulang sebelum menyimpan.');
  await tx.execute({sql:'DELETE FROM website_campaign_exclusions WHERE campaign_id=?',args:[CAMPAIGN_ID]});
  for(const id of excluded){const p=(await tx.execute({sql:'SELECT id FROM products WHERE id=?',args:[id]})).rows[0];if(!p)throw new AppError(400,'Salah satu produk tidak ditemukan.');await tx.execute({sql:'INSERT INTO website_campaign_exclusions(campaign_id,product_id) VALUES(?,?)',args:[CAMPAIGN_ID,id]});}
  await tx.commit();return {ok:true};
 }catch(e){await tx.rollback();throw e}finally{tx.close()}
}
