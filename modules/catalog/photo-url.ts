export type PhotoSize='thumb'|'cardSmall'|'card'|'detail';
export function photoUrl(key:string,size?:PhotoSize){return '/api/photos/'+encodeURIComponent(key)+(size?'?size='+size:'')}
export type PhotoUrls=Record<string,Partial<Record<PhotoSize,string>>>;
export function validatedPhotoUrl(value:unknown,key:string,size:PhotoSize){
 if(typeof value!=='string'||!/^[a-f0-9-]{36}$/.test(key)||!['thumb','cardSmall','card','detail'].includes(size))return null;
 try{const url=new URL(value),prefix='/products/preview-v1/'+key+'/'+size+'-';
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/.test(url.hostname)&&url.pathname.startsWith(prefix)&&/^[a-f0-9-]{36}\.webp$/.test(url.pathname.slice(prefix.length))?url.href:null;
 }catch{return null}
}
export function publicPhotoUrl(key:string,size:PhotoSize,urls?:PhotoUrls){return validatedPhotoUrl(urls?.[key]?.[size],key,size)??'/api/product-images/'+encodeURIComponent(key)+'?size='+size}
export function nextPhotoFallback(current:string|null,key:string,size?:PhotoSize){
 const original=photoUrl(key);if(current===original)return null;
 const preview=size?photoUrl(key,size):null;
 return preview&&current!==preview?preview:original;
}
export function fallbackPhoto(image:HTMLImageElement,key:string,size?:PhotoSize){
 const next=nextPhotoFallback(image.getAttribute('src'),key,size);
 if(next){image.removeAttribute?.('srcset');image.removeAttribute?.('sizes');image.src=next;}
}
// An SSR image can fail before React attaches its error listener. Inspect only
// completed failed images at mount; healthy/in-flight images make no request.
export function recoverPhotoOnMount(image:HTMLImageElement|null,key:string,size?:PhotoSize){
 if(image?.complete&&image.naturalWidth===0)fallbackPhoto(image,key,size);
}
