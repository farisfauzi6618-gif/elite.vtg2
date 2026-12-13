import {campaignConfig,publicCampaign} from '@/modules/order/campaign-server';
import Catalog from '@/app/catalog';
import {Suspense} from 'react';
import {TestimonialsSection} from '@/components/testimonials-section';
import {initialListing,type ListingSearch} from '@/modules/catalog/initial-listing';
export const dynamic='force-dynamic';
export const metadata={alternates:{canonical:'https://elitevtg.com/'}};
export default async function Home({searchParams}:{searchParams:Promise<ListingSearch>}){const [listing,config]=await Promise.all([initialListing(await searchParams),campaignConfig()]),campaign=await publicCampaign([...(listing?.products??[]),...(listing?.featured??[])].map(p=>p.id),config);return <Catalog initialListing={listing} campaign={campaign}><Suspense fallback={null}><TestimonialsSection/></Suspense></Catalog>;}
