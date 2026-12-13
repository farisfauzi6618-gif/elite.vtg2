import {api, body, json, originCheck, rate, AppError} from '@/modules/order/order-server';
import {customerReviewState, submitCustomerReview, withdrawReviewConsent} from '@/modules/reviews/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Capability stays in Authorization, never in URL/query, HTML, analytics or logs.
export const GET = (request: Request) => api(async () => {await rate(request, 'review_access', 100); return json(await customerReviewState(request));});
export const POST = (request: Request) => api(async () => {
 originCheck(request); await rate(request, 'review_submit', 30);
 const input = await body(request);
 if (input.action === 'withdraw') return json(await withdrawReviewConsent(request));
 if (input.action !== 'submit') throw new AppError(400, 'Tindakan tidak dikenal.');
 return json(await submitCustomerReview(request, input), 201);
});
