import {db} from './order-server';
import type {Order} from './order-types';
import {choiceLabel,type Product} from '@/modules/catalog/catalog-types';
import {productShareUrl,PRODUCT_SHARE_ORIGIN} from '@/modules/catalog/product-share';

type ProductLink={text:string;url:string};
type Line={productId:string;groupId?:string;name?:string;label?:string;colorVariantId?:string};
type Metadata={id:string;name:string;variants:string;group_id:string|null;fits:string|null;length_cm:number|null;width_cm:number|null;color_variant_id:string|null};
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
function array(value:unknown):unknown[]{try{const parsed=typeof value==='string'?JSON.parse(value):value;return Array.isArray(parsed)?parsed:[]}catch{return []}}
const label=(v:unknown)=>typeof v==='string'?Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').replace(/\s+/g,' ').trim()).slice(0,64).join(''):'';

/** One bounded metadata read; a missing reference never blocks proof delivery. */
export async function reserveProductLinks(order:Pick<Order,'catalog_items_json'>):Promise<ProductLink[]>{
 try{
  const lines=array(order.catalog_items_json).slice(0,20).filter((v):v is Line=>!!v&&typeof v==='object'&&identifier((v as Line).productId));
  if(!lines.length)return [];
  const ids=[...new Set(lines.map(v=>v.productId))],groups=[...new Set(lines.map(v=>v.groupId).filter(identifier))];
  const rows=(await db().prepare(`SELECT p.id,p.name,
   (SELECT json_group_array(json_object('id',json_extract(v.value,'$.id'),'name',json_extract(v.value,'$.name'),'active',json_extract(v.value,'$.active'))) FROM json_each(p.color_variants) v) AS variants,
   g.id AS group_id,g.fits,g.length_cm,g.width_cm,g.color_variant_id
   FROM products p LEFT JOIN size_groups g ON g.product_id=p.id AND ${groups.length?'g.id IN ('+groups.map(()=>'?').join(',')+')':'0'}
   WHERE p.status='published' AND p.deleted_at IS NULL AND p.id IN (${ids.map(()=>'?').join(',')})`).bind(...groups,...ids).all<Metadata>()).results;
  const found:ProductLink[]=[],seen=new Set<string>();
  for(const line of lines){
   const product=rows.find(r=>r.id===line.productId);if(!product)continue;
   const group=rows.find(r=>r.id===line.productId&&r.group_id===line.groupId);
   const colors=array(product.variants).filter((v):v is {id:string;name:string;active:boolean|number}=>!!v&&typeof v==='object'&&identifier((v as {id?:unknown}).id)&&typeof(v as {name?:unknown}).name==='string');
   const color=colors.find(v=>v.id===(line.colorVariantId||group?.color_variant_id));
   const fits=array(group?.fits).filter((v):v is string=>typeof v==='string');
   const knownColor=!!color&&(line.colorVariantId===color.id||!!group&&typeof line.label==='string'&&line.label===choiceLabel({fits,lengthCm:group.length_cm,widthCm:group.width_cm,colorName:color.name}));
   // Never silently open another color when an old/removed variant is ambiguous.
   if((colors.length||line.colorVariantId||group?.color_variant_id)&&(!knownColor||!color||color.active!==true&&color.active!==1))continue;
   const url=productShareUrl({id:product.id,status:'published',...(color?{selectedColorVariantId:color.id}:{})} as Product);
   if(seen.has(url))continue;seen.add(url);
   found.push({text:label('Lihat produk · '+(label(line.name)||label(product.name)||String(found.length+1))),url});
  }
  return found;
 }catch{return []}
}

/** Keep product links after confirmation, without trusting arbitrary webhook URLs. */
export function reserveProductLinkMarkup(value:unknown){
 const keyboard=value&&typeof value==='object'?(value as {inline_keyboard?:unknown}).inline_keyboard:null;
 const links:ProductLink[]=[],seen=new Set<string>();
 if(Array.isArray(keyboard))for(const row of keyboard.slice(0,21)){
  if(!Array.isArray(row))continue;
  for(const button of row.slice(0,2)){
   if(links.length>=20||!button||typeof button!=='object'||typeof button.url!=='string')continue;
   try{
    const url=new URL(button.url),color=url.searchParams.get('color');
    if(url.origin!==PRODUCT_SHARE_ORIGIN||url.username||url.password||url.port||url.hash||!/^\/produk\/[A-Za-z0-9_-]{1,100}$/.test(url.pathname)||[...url.searchParams.keys()].some(k=>k!=='color')||url.searchParams.getAll('color').length>1||color!==null&&!identifier(color)||seen.has(url.href))continue;
    const text=label(button.text);if(!text)continue;
    seen.add(url.href);links.push({text,url:url.href});
   }catch{/* Invalid markup never prevents a successful confirmation. */}
  }
 }
 return {inline_keyboard:links.map(link=>[link])};
}
