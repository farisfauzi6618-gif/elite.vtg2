import sharp,{type OutputInfo} from 'sharp';
import {db,bucket,image,AppError} from './order-server';
export async function saveCampaignBanner(request:Request){
 const {bytes,form}=await image(request);if([...form.keys()].some(k=>k!=='file'))throw new AppError(400,'Unggahan tidak valid.');
 let encoded:Buffer,info:OutputInfo;
 try{const input=sharp(Buffer.from(bytes),{limitInputPixels:16000000,animated:false}),meta=await input.metadata();if(!meta.width||!meta.height||meta.width*meta.height>16000000||!['jpeg','png','webp'].includes(meta.format??'')||(meta.pages??1)>1)throw Error();const result=await input.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer({resolveWithObject:true});encoded=result.data;info=result.info;}catch{throw new AppError(400,'Gunakan gambar JPG, PNG, WebP statis maksimal 16 megapiksel.');}
 const id=crypto.randomUUID(),key='campaign-banners/'+id;await bucket().put(key,encoded,{httpMetadata:{contentType:'image/webp'}});
 try{await db().prepare('INSERT INTO website_campaign_banner_assets VALUES(?,?,?,?,?,?,?)').bind(id,key,'image/webp',encoded.byteLength,info.width,info.height,Date.now()).run();}catch(e){await bucket().delete(key);throw e;}
 return {id,width:info.width,height:info.height};
}
export async function readCampaignBanner(id:string,preview=false){
 if(!/^[a-f0-9-]{36}$/.test(id))throw new AppError(404,'Banner tidak ditemukan.');
 const row=await db().prepare(`SELECT a.storage_key,a.content_type FROM website_campaign_banner_assets a WHERE a.id=? ${preview?'':"AND EXISTS(SELECT 1 FROM website_campaigns c WHERE c.banner_asset_id=a.id AND c.banner_type='image' AND c.enabled=1 AND c.lifecycle='published' AND c.starts_at<=? AND c.ends_at>?)"}`).bind(...(preview?[id]:[id,Date.now(),Date.now()])).first<{storage_key:string;content_type:string}>();if(!row)throw new AppError(404,'Banner tidak tersedia.');
 const object=await bucket().get(row.storage_key);if(!object)throw new AppError(404,'Banner tidak tersedia.');
 return new Response(object.body as BodyInit,{headers:{'Content-Type':row.content_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});
}
