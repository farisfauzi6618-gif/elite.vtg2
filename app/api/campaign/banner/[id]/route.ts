import {api} from '@/modules/order/order-server';import {readCampaignBanner} from '@/modules/order/campaign-banner-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const GET=(_r:Request,{params}:{params:Promise<{id:string}>})=>api(async()=>readCampaignBanner((await params).id));
