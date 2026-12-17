import {refreshMalaysiaFx} from '@/modules/order/malaysia-fx-server';
import {malaysiaConfig,saveMalaysiaConfig} from '@/modules/order/malaysia-server';
import { api,json,owner,originCheck,body,AppError,text,rate } from "@/modules/order/order-server";
import { shippingSettings,saveShippingSettings,kiriminClient } from "@/modules/order/shipping-settings";
import { ensureTelegramWebhook } from "@/modules/order/telegram-actions";
import { ensureKiriminWebhook } from "@/modules/order/kirimin-webhook";
export const GET=(r:Request)=>api(async()=>{await owner(r);return json({...await shippingSettings(),malaysia:await malaysiaConfig()});});
export const POST=(r:Request)=>api(async()=>{originCheck(r);await owner(r);const v=await body(r);
 if(v.action==='save-malaysia'){await saveMalaysiaConfig(v);if(v.autoRate===true)await refreshMalaysiaFx({trigger:'admin'});return json({malaysia:await malaysiaConfig()});}
 if(v.action==='refresh-malaysia-rate'){if(Object.keys(v).some(key=>!['action','revision'].includes(key)))throw new AppError(400,'Permintaan kurs tidak valid.');await rate(r,'malaysia_fx_admin',4);if(v.revision!==(await malaysiaConfig()).revision)throw new AppError(409,'Pengaturan berubah. Muat ulang sebelum memperbarui kurs.');const result=await refreshMalaysiaFx({trigger:'admin'});return json({malaysia:await malaysiaConfig(),result});}
 if(v.action==="save"){await saveShippingSettings(v);return json(await shippingSettings());}
 if(v.action==="search"){const q=text(v.query,"Wilayah",3,100);return json({locations:await (await kiriminClient()).search(q)});}
 if(v.action==="webhook"){await ensureTelegramWebhook();return json(await shippingSettings());}
 if(v.action==="kirimin-webhook"){await ensureKiriminWebhook();return json(await shippingSettings());}
 throw new AppError(400,"Tindakan tidak valid.");
});

export const runtime="nodejs";
export const dynamic="force-dynamic";
