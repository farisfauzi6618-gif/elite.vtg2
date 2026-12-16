import type {Product} from './catalog-types';
import type {PhotoSize} from './photo-url';
import {publicMediaEnabled,publicProductMediaUrl} from './public-product-media';
import {withReadyProductMedia} from './ready-product-media';
import {photoPreview} from './photo-preview';

export const PRODUCT_MEDIA_PREPARE_LIMIT=6;
export function productCoverMediaJobs(product:Product){
 if(product.status!=='published'||product.deletedAt)return [];
 const stocked=(color?:string)=>product.groups.some(g=>(g.qty??0)>0&&(color?g.colorVariantId===color:!g.colorVariantId));
 const keys=[...(stocked()?[product.photoKey]:[]),...(product.colorVariants??[]).filter(v=>v.active&&stocked(v.id)).map(v=>v.photoKey)];
 const covers=[...new Set(keys.filter((key):key is string=>typeof key==='string'&&/^[a-f0-9-]{36}$/.test(key)))];
 const jobs:{key:string;size:PhotoSize}[]=[];
 for(const size of ['cardSmall','thumb','card'] as const)for(const key of covers){
  if(!product.photoUrls?.[key]?.[size])jobs.push({key,size});
  if(jobs.length===PRODUCT_MEDIA_PREPARE_LIMIT)return jobs;
 }
 return jobs;
}

// Only called by authenticated admin mutations via Next after(). No catalogue
// read, cron, original export or customer checkout triggers a bulk warm-up.
export async function prepareProductCoverMedia(product:Product){
 if(!publicMediaEnabled()||product.status!=='published'||product.deletedAt)return;
 try{
  const [ready]=await withReadyProductMedia([product]),deadline=Date.now()+12_000;
  for(const {key,size} of productCoverMediaJobs(ready)){
   if(Date.now()>=deadline)break;
   // The resolver rechecks live publication and owns the cross-instance lease.
   await publicProductMediaUrl(key,size,photoPreview);
  }
 }catch{/* Optional preparation must never turn a saved product into an error. */}
}
