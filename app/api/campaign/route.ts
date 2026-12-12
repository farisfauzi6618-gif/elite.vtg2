import {api,json} from '@/modules/order/order-server';
import {publicCampaign} from '@/modules/order/campaign-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=()=>api(async()=>json(await publicCampaign()));
