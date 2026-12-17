
import {L} from '@/components/i18n';
import Link from 'next/link';
import type {PublicReview} from '@/modules/reviews/types';
import './customer-reviews.css';

export function ReviewCard({review}: {review: PublicReview}) {
 return <article className="customer-review-card">
  {review.rating !== null && <div className="customer-review-rating" role="img" aria-label={`${review.rating} dari 5 bintang`}><span aria-hidden="true">{'★'.repeat(review.rating)}<span className="customer-review-empty-stars">{'☆'.repeat(5 - review.rating)}</span></span></div>}
  {review.comment ? <blockquote><p>{review.comment}</p></blockquote> : <p className="customer-review-rating-only"><L text="Rating dari pelanggan"/></p>}
  <footer><span className="customer-review-name">{review.displayName}</span>{review.verifiedPurchase && <span className="customer-review-verified"><L text="Verified Purchase"/></span>}<time dateTime={new Date(review.reviewedAt).toISOString()}>{new Date(review.reviewedAt).toLocaleDateString('id-ID', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta'})}</time></footer>
  {review.reply && <div className="customer-review-reply"><span><L text="ELITE.VTG"/></span><p>{review.reply}</p></div>}
 </article>;
}
export function CustomerTestimonials({reviews, all = false}: {reviews: PublicReview[]; all?: boolean}) {
 if (!reviews.length && !all) return null;
 return <section className="customer-testimonials" aria-labelledby="customer-testimonials-title">
  <div className="customer-testimonials-heading"><div><p className="customer-review-eyebrow"><L text="THE ELITE EXPERIENCE"/></p>{all ? <h1 id="customer-testimonials-title"><L text="Words From Our Customers"/></h1> : <h2 id="customer-testimonials-title"><L text="Words From Our Customers"/></h2>}</div>{!all && <Link prefetch={false} href="/reviews"><L text="Lihat semua ulasan "/><span aria-hidden="true"><L text="↗"/></span></Link>}</div>
  {reviews.length ? <div className="customer-review-grid">{reviews.map(review => <ReviewCard key={review.id} review={review}/>)}</div> : <p className="customer-review-no-results"><L text="Belum ada ulasan yang dipublikasikan."/></p>}
 </section>;
}
