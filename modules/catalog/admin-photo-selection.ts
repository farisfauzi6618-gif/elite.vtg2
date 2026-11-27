import {productPhotos,type Product} from './catalog-types';

/** Both callers choose an explicit color; never combine private or other-color galleries. */
export function adminPhotoSelection(product:Product,colorId:string|null){
 const colors=product.colorVariants??[],color=colors.find(v=>v.id===colorId);
 if(colorId&&!color||colors.length&&!colorId)throw Error('Pilih warna foto yang tersedia, lalu coba lagi.');
 return {id:product.id,version:product.version,colorId:color?.id??null,photoKeys:productPhotos(color??product)};
}

export async function loadAdminPhotoKeys(id:string,version:number,colorId:string|null,signal:AbortSignal,fetcher:typeof fetch=fetch){
 const query=new URLSearchParams({view:'photos',id});if(colorId)query.set('color',colorId);
 const controller=new AbortController(),cancel=()=>controller.abort(signal.reason);
 signal.addEventListener('abort',cancel,{once:true});let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;controller.abort();},15000);
 try{
  if(signal.aborted)throw signal.reason??new DOMException('Dibatalkan','AbortError');
  const response=await fetcher('/api/admin/katalog?'+query,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
  if(response.status===401||response.status===403)throw Error('Sesi admin berakhir. Masuk kembali, lalu coba lagi.');
  if(!response.ok)throw Error(response.status===404?'Barang tidak tersedia. Muat ulang stok.':'Daftar foto belum dapat dimuat. Coba lagi.');
  const data=await response.json();
  if(data?.id!==id||data?.version!==version||data?.colorId!==colorId)throw Error('Data barang berubah. Muat ulang stok sebelum menyimpan foto.');
  if(!Array.isArray(data.photoKeys))throw Error('Daftar foto belum lengkap. Muat ulang stok.');
  return data.photoKeys as string[];
 }catch(error){if(timedOut)throw Error('Koneksi terlalu lama. Coba lagi saat jaringan stabil.');throw error;}
 finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
}
