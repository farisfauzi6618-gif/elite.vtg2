import {api,json,body,originCheck,owner,rate} from '@/modules/order/order-server';
import {campaignAdmin,saveCampaignSettings} from '@/modules/order/campaign-admin';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=(r:Request)=>api(async()=>{await owner(r);await rate(r,'campaign_admin_read',60);return json(await campaignAdmin(new URL(r.url).searchParams.get('q')??''));});
export const POST=(r:Request)=>api(async()=>{originCheck(r);const actor=await owner(r);await rate(r,'campaign_admin_write',30);return json(await saveCampaignSettings(await body(r),actor.userId));});
