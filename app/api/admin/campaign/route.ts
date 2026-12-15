import {api,json,body,originCheck,owner,rate,AppError} from '@/modules/order/order-server';
import {campaignAdmin,campaignList,saveCampaign,campaignAction,saveCampaignSettings} from '@/modules/order/campaign-admin';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=(r:Request)=>api(async()=>{await owner(r);await rate(r,'campaign_admin_read',60);const p=new URL(r.url).searchParams;return json(p.get('view')==='list'?await campaignList():await campaignAdmin(p.get('q')??'',p.get('id')??undefined));});
export const POST=(r:Request)=>api(async()=>{originCheck(r);const actor=await owner(r);await rate(r,'campaign_admin_write',30);const v=await body(r,70000);if(v.action==='save')return json(await saveCampaign(v,actor.userId));if(['duplicate','activate','deactivate','end','archive','delete'].includes(String(v.action))){if(typeof v.id!=='string'||v.id.length>100)throw new AppError(400,'Campaign tidak valid.');return json(await campaignAction(v.id,String(v.action),v.revision,actor.userId));}if(v.action!==undefined)throw new AppError(400,'Tindakan tidak valid.');return json(await saveCampaignSettings(v,actor.userId));});
