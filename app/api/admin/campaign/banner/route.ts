import {api,json,owner,originCheck,rate} from '@/modules/order/order-server';
import {saveCampaignBanner,readCampaignBanner} from '@/modules/order/campaign-banner-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const POST=(r:Request)=>api(async()=>{originCheck(r);await owner(r);await rate(r,'campaign_banner_upload',15);return json(await saveCampaignBanner(r));});
export const GET=(r:Request)=>api(async()=>{await owner(r);await rate(r,'campaign_banner_preview',60);return readCampaignBanner(new URL(r.url).searchParams.get('id')??'',true);});
