import Link from 'next/link';
import {CustomerTestimonials} from '@/components/customer-testimonials';
import {publicReviews} from '@/modules/reviews/server';
export const dynamic = 'force-dynamic';
export const metadata = {title: 'Words From Our Customers', alternates: {canonical: 'https://elitevtg.com/reviews'}};
export default async function ReviewsPage({searchParams}: {searchParams: Promise<{page?: string}>}) {
 const raw = (await searchParams).page ?? '1', page = /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : 1;
 let result;
 try {result = await publicReviews(page);} catch {return <main className="customer-reviews-page"><Link href="/">elite.vtg</Link><h1>Words From Our Customers</h1><p>Ulasan belum dapat dimuat. Silakan coba lagi.</p></main>;}
 return <main className="customer-reviews-page"><Link className="customer-reviews-brand" href="/">elite.vtg</Link><CustomerTestimonials reviews={result.reviews} all/>{(page > 1 || result.hasMore) && <nav className="customer-reviews-pagination" aria-label="Halaman ulasan">{page > 1 && <Link prefetch={false} href={'/reviews?page=' + (page - 1)}>Sebelumnya</Link>}<span>Halaman {page}</span>{result.hasMore && <Link prefetch={false} href={'/reviews?page=' + (page + 1)}>Selanjutnya</Link>}</nav>}<Link className="customer-reviews-back" href="/">Kembali ke koleksi</Link></main>;
}
