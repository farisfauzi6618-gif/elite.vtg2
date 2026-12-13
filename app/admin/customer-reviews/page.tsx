import {requireOwnerUser} from '@/lib/auth/owner';
import ReviewsAdmin from './ui';
import './reviews-admin.css';
export const dynamic = 'force-dynamic';
export const metadata = {title: 'Customer Reviews', robots: {index: false, follow: false}, referrer: 'no-referrer' as const};
export default async function ReviewsAdminPage({searchParams}: {searchParams: Promise<{order?: string}>}) {
 await requireOwnerUser('/admin/customer-reviews');
 const order = (await searchParams).order;
 return <ReviewsAdmin initialOrder={typeof order === 'string' && /^EV-\d{6}-[A-F0-9]{8}$/.test(order) ? order : ''}/>;
}
