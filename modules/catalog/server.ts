import {publicProductCode} from './product-code';
import {safeError} from '@/lib/safe-error';
import {ownerIdentityId} from '@/lib/auth/admin-security';
import {materialFromRow} from './material';
import {resolveColorGroups} from './color-variants';
import {reservedQuantitySql} from './reserve-inventory';
import {CATEGORIES} from '@/modules/catalog/taxonomy';
import { headers } from 'next/headers';
import { teamIdentity } from '@/modules/catalog/team-access';
import { readLimitedText } from '@/modules/catalog/request-limits';
import { env } from '@/lib/env';
import { getOwnerUser } from '@/lib/auth/owner';
import type { Product, SizeGroup } from '@/modules/catalog/catalog-types';
export class AppError extends Error { constructor(public status:number,message:string,public detail:Record<string,unknown>={}){super(message)} }
export function db(){if(!env.DB)throw new AppError(503,'Database belum tersedia. Input Anda tetap ada; coba lagi nanti.');return env.DB}
export function bucket(){if(!env.BUCKET)throw new AppError(503,'Penyimpanan foto belum tersedia. Coba lagi nanti.');return env.BUCKET}
export function checkAdminOrigin(request:Request){if(request.method!=='GET'){if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')throw new AppError(403,'Permintaan harus berasal dari aplikasi katalog.')}}
export async function requireOwner(request?:Request){
 const user=await getOwnerUser(request);if(!user)throw new AppError(401,'Masuk dengan akun pemilik terlebih dahulu.');
 const allow=env.ADMIN_EMAIL?.trim().toLowerCase();if(!allow||(!user.delegated&&user.email.trim().toLowerCase()!==allow))throw new AppError(403,'Akun ini tidak mempunyai akses admin ELITE.VTG.');
 const principalId=user.delegated?ownerIdentityId():user.userId;
 // The signed-in owner identity is created only by the password-verified session service.
 let access=await db().prepare('SELECT user_id FROM admin_access WHERE id=1').first<{user_id:string}>();
 if(!access){
  await db().prepare('INSERT INTO admin_access(id,user_id,created_at) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING').bind(principalId,new Date().toISOString()).run();
  // Re-read after conflict resolution; never trust the attempted first binding.
  access=await db().prepare('SELECT user_id FROM admin_access WHERE id=1').first<{user_id:string}>();
 }
 if(!access||access.user_id!==principalId)throw new AppError(403,'Halaman ini hanya untuk akun pemilik ELITE.VTG yang terdaftar.');

 if(request&&request.method!=='GET'){
  const origin=request.headers.get('origin');if(origin!==new URL(request.url).origin)throw new AppError(403,'Permintaan harus berasal dari aplikasi katalog.');
  if(request.headers.get('sec-fetch-site')==='cross-site')throw new AppError(403,'Permintaan lintas situs ditolak.');
 }
 return {...user,role:'owner' as const};
}
export async function requireAdmin(request?:Request){
 if(request)checkAdminOrigin(request);
 try{return await requireOwner(request)}catch(e){if(!(e instanceof AppError)||![401,403].includes(e.status))throw e}
 const cookie=request?request.headers.get('cookie'):(await headers()).get('cookie');
 const member=await teamIdentity(cookie);
 if(member)return member;
 const user=await getOwnerUser(request);throw new AppError(user?403:401,'Akses admin membutuhkan akun pemilik atau tautan tim yang masih aktif.');
}
export async function isAdmin(request?:Request){try{await requireAdmin(request);return true}catch{return false}}
export function response(data:unknown,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
export async function boundary(action:()=>Promise<Response>){try{return await action()}catch(e){if(e instanceof AppError)return response({error:e.message,...e.detail},e.status);if(e instanceof Error&&/Stock is locked|Variant is locked/.test(e.message))return response({error:'Barang sedang terkunci oleh Reserve aktif. Perbarui stok dan periksa Reserve.'},409);console.error('Catalog operation failed',safeError(e));return response({error:'Penyimpanan gagal. Data masukan tetap ada; muat ulang atau coba lagi.'},503)}}
export function groupFromRow(r:any):SizeGroup{return {salePrice:r.sale_price??null,discountTitle:r.discount_title??null,colorVariantId:r.color_variant_id??null,reservedQty:Number(r.reserved_qty??0),id:r.id,productId:r.product_id,label:r.label,tagSize:r.tag_size,fits:JSON.parse(r.fits),lengthCm:r.length_cm,widthCm:r.width_cm,qty:r.qty,price:r.price,condition:r.condition,defects:r.defects,revision:r.revision,sortOrder:r.sort_order}}
export function productFromRow(r:any,groups:SizeGroup[]):Product{return resolveColorGroups({productCode:publicProductCode(r.public_number,r.public_code),legacyProductCode:r.public_code??null,...materialFromRow(r),...(r.deleted_at?{deletedAt:r.deleted_at}:{}),salePrice:r.sale_price??null,discountTitle:r.discount_title??null,saleColorsShared:r.sale_colors_shared===1,isFeatured:r.is_featured===1,featuredPosition:r.featured_position??null,colorVariants:JSON.parse(r.color_variants??'[]'),defaultColorVariantId:r.default_color_variant_id??null,id:r.id,shortcode:r.shortcode,instagramUrl:r.instagram_url,name:r.name,brand:r.brand,category:r.category,legacyCategory:r.legacy_category??'',features:JSON.parse(r.feature_ids??'[]'),categoryNeedsReview:!CATEGORIES.includes(r.category),color:r.color,price:r.price,condition:r.condition,defects:r.defects,photoKey:r.photo_key,photoKeys:JSON.parse(r.photo_keys??'[]'),description:r.description??'',caption:r.caption,warnings:JSON.parse(r.warnings),reviewed:r.reviewed===1,status:r.status,createdAt:r.created_at,updatedAt:r.updated_at,publishedAt:r.published_at,orderableAt:r.orderable_at??null,soldAt:r.sold_at??null,soldHidden:r.sold_hidden===1,version:r.version,groups})}
export async function readProduct(id:string){const d=db();const r=await d.prepare('SELECT * FROM products WHERE id=? AND deleted_at IS NULL').bind(id).first();if(!r)throw new AppError(404,'Barang tidak ditemukan.');const g=await d.prepare(`SELECT g.*,${reservedQuantitySql('g')} AS reserved_qty FROM size_groups g WHERE product_id=? ORDER BY sort_order,id`).bind(id).all();return productFromRow(r,g.results.map(groupFromRow))}
export async function readProducts(admin=false,cards=false,trash=false){
 const d=db(),cutoff=new Date(Date.now()-30*86400000).toISOString();
 const columns=cards?`id,public_code,public_number,deleted_at,'' AS shortcode,'' AS instagram_url,name,brand,category,legacy_category,feature_ids,color,price,sale_price,discount_title,sale_colors_shared,condition,defects,photo_key,'[]' AS photo_keys,${admin?"'' AS description":'description'},'' AS caption,'[]' AS warnings,reviewed,status,created_at,updated_at,published_at,orderable_at,sold_at,sold_hidden,version,is_featured,featured_position,default_color_variant_id,COALESCE((SELECT json_group_array(json_remove(value,'$.photoKeys')) FROM json_each(products.color_variants)),'[]') AS color_variants`:'*';
 const query=admin?d.prepare(`SELECT ${columns} FROM products WHERE deleted_at IS ${trash?'NOT ':''}NULL ORDER BY ${trash?'deleted_at':'created_at'} DESC`):d.prepare(`SELECT ${columns} FROM products WHERE deleted_at IS NULL AND status='published' AND (EXISTS (SELECT 1 FROM size_groups g WHERE g.product_id=products.id AND g.qty>0) OR (sold_hidden=0 AND sold_at IS NOT NULL AND julianday(sold_at)>=julianday(?))) ORDER BY published_at DESC`).bind(cutoff);
 const p=await query.all();if(!p.results.length)return [];
 const groups=admin?d.prepare(`SELECT g.*,${reservedQuantitySql('g')} AS reserved_qty FROM size_groups g JOIN products p ON p.id=g.product_id WHERE p.deleted_at IS ${trash?'NOT ':''}NULL ORDER BY g.sort_order,g.id`):d.prepare(`SELECT g.*,${reservedQuantitySql('g')} AS reserved_qty FROM size_groups g JOIN products p ON p.id=g.product_id WHERE p.deleted_at IS NULL AND p.status='published' AND (g.qty>0 OR json_array_length(p.color_variants)>0 OR (p.sold_hidden=0 AND p.sold_at IS NOT NULL AND julianday(p.sold_at)>=julianday(?) AND NOT EXISTS(SELECT 1 FROM size_groups stocked WHERE stocked.product_id=p.id AND stocked.qty>0))) ORDER BY g.sort_order,g.id`).bind(cutoff);
 const g=await groups.all(),byProduct=new Map<string,SizeGroup[]>();
 for(const row of g.results as any[]){const list=byProduct.get(row.product_id)??[];list.push(groupFromRow(row));byProduct.set(row.product_id,list);}
 return p.results.map((r:any)=>productFromRow(r,byProduct.get(r.id)??[]));
}
export async function readHistory(id:string){const h=await db().prepare("SELECT h.*,g.label,CASE WHEN t.name IS NOT NULL THEN t.name WHEN h.actor=(SELECT user_id FROM admin_access WHERE id=1) THEN 'Pemilik' WHEN h.actor LIKE 'delegate:%' THEN 'Pengelola tambahan' ELSE 'Sistem / pembayaran' END AS actor_name FROM stock_history h JOIN size_groups g ON g.id=h.group_id LEFT JOIN team_access t ON h.actor=('team:'||t.id) WHERE h.product_id=? ORDER BY h.rowid DESC LIMIT 50").bind(id).all();return h.results.map((r:any)=>({id:r.id,groupId:r.group_id,label:r.label,beforeQty:r.before_qty,afterQty:r.after_qty,reason:r.reason,createdAt:r.created_at,undoOf:r.undo_of,afterRevision:r.after_revision,actorName:r.actor_name}))}
export async function readJson(request:Request){if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new AppError(415,'Gunakan formulir aplikasi untuk mengirim data.');const raw=await readLimitedText(request,150000);try{return JSON.parse(raw)}catch{throw new AppError(400,'Data formulir tidak valid.')}}
export function textValue(v:unknown,max=500){if(typeof v!=='string')return '';return v.trim().slice(0,max)}
export function optionalText(v:unknown,max=500){if(v===null||v===undefined||v==='')return null;if(typeof v!=='string')throw new AppError(400,'Isian teks tidak valid.');return v.trim().slice(0,max)||null}
export function integerValue(v:unknown,label:string,max=1e9,nullable=true){if(v===null||v===undefined||v===''){if(nullable)return null;throw new AppError(400,`${label} wajib diisi.`)}if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>max)throw new AppError(400,`${label} harus bilangan bulat 0–${max}.`);return v}
export function measureValue(v:unknown){if(v==null||v==='')return null;if(typeof v!=='number'||!Number.isFinite(v)||v<=0||v>300)throw new AppError(400,'Ukuran aktual harus lebih dari 0 dan maksimal 300 cm.');return v}
