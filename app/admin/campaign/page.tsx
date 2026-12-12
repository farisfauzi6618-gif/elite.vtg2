import {requireOwnerUser} from '@/lib/auth/owner';
import {requireOwner} from '@/modules/catalog/server';
import CampaignAdmin from './ui';
export const dynamic='force-dynamic';
export const metadata={title:'Campaign 12.12',robots:{index:false,follow:false}};
export default async function Page(){await requireOwnerUser('/admin/campaign');await requireOwner();return <CampaignAdmin/>}
