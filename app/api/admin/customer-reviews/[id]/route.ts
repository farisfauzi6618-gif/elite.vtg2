import {api, body, json, originCheck, rate} from '@/modules/order/order-server';
import {reviewsOwner, moderateReview, reviewAudit} from '@/modules/reviews/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = {params: Promise<{id: string}>};
export const PATCH = (request: Request, context: Context) => api(async () => {
 originCheck(request); const actor = await reviewsOwner(request); await rate(request, 'reviews_moderation', 100);
 return json(await moderateReview((await context.params).id, await body(request), actor.userId));
});
export const GET = (request: Request, context: Context) => api(async () => {
 await reviewsOwner(request); await rate(request, 'reviews_audit', 100);
 return json({events: await reviewAudit((await context.params).id)});
});
