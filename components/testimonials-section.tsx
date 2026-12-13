import {reviewHomepage} from '@/modules/reviews/server';
import {CustomerTestimonials} from './customer-testimonials';
export async function TestimonialsSection() {return <CustomerTestimonials reviews={await reviewHomepage()}/>;}
