import {api, json, originCheck, rate} from '@/modules/order/order-server';
import {reviewsOwner} from '@/modules/reviews/server';
import {readReviewEvidence, saveReviewEvidence} from '@/modules/reviews/evidence';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = {params: Promise<{id: string}>};
export const GET = (request: Request, context: Context) => api(async () => {
 await reviewsOwner(request); await rate(request, 'reviews_evidence_read', 60);
 return readReviewEvidence((await context.params).id);
});
export const POST = (request: Request, context: Context) => api(async () => {
 originCheck(request); await reviewsOwner(request); await rate(request, 'reviews_evidence_upload', 30);
 return json(await saveReviewEvidence((await context.params).id, request));
});
