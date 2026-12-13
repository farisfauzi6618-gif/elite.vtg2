import ReviewForm from './ui';
import '@/components/customer-reviews.css';
export const metadata = {title: 'Ceritakan pengalaman Anda', robots: {index: false, follow: false}, referrer: 'no-referrer' as const};
export default function ReviewPage() {return <ReviewForm/>;}
