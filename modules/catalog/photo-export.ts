import sharp from 'sharp';
import {AppError,bucket,db} from './server';

// Keep each response below the function payload limit. The source stays intact.
export const PHOTO_EXPORT_FILE_BYTES=4*1024*1024;
const SOURCE_BYTES=8*1024*1024;
export async function exportProductPhoto(key:string){
 const photo=await db().prepare('SELECT key FROM photos WHERE key=?').bind(key).first();
 if(!photo)throw new AppError(404,'Foto produk tidak ditemukan.');
 const object=await bucket().get(key,{useCache:false});
 if(!object)throw new AppError(404,'Foto produk tidak ditemukan.');
 if(object.size>SOURCE_BYTES){if(object.body instanceof ReadableStream)await object.body.cancel();throw new AppError(413,'Foto sumber terlalu besar untuk disiapkan.');}
 const bytes=new Uint8Array(await object.arrayBuffer());
 if(!bytes.length||bytes.byteLength>SOURCE_BYTES)throw new AppError(413,'Ukuran foto sumber tidak didukung.');
 let output:Uint8Array,type:string;
 try{
  const image=sharp(bytes,{limitInputPixels:64_000_000}),meta=await image.metadata();
  if(!meta.width||!meta.height||meta.width*meta.height>64_000_000||(meta.pages??1)>1)throw Error('Unsupported image');
  if(meta.format==='jpeg'||meta.format==='png'){output=bytes;type=meta.format==='jpeg'?'image/jpeg':'image/png';}
  else if(meta.format==='webp'){output=new Uint8Array(await image.rotate().flatten({background:'#fff'}).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toBuffer());type='image/jpeg';}
  else throw Error('Unsupported image');
 }catch{throw new AppError(422,'Foto ini belum dapat dibaca untuk ekspor. Gunakan foto JPG atau PNG yang valid.');}
 if(output.byteLength>PHOTO_EXPORT_FILE_BYTES)throw new AppError(413,'Foto ini melebihi batas ekspor 4 MB. Gunakan foto JPG yang lebih kecil.');
 return {body:output,type};
}
