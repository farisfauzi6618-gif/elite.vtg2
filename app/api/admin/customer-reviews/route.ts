import {api, body, json, originCheck, rate, AppError} from '@/modules/order/order-server';
import {reviewsOwner, adminReviews, addHistoricalReview, reviewOrder, recordReviewPermission, requestReview, revokeReviewRequest} from '@/modules/reviews/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => api(async () => {
 await reviewsOwner(request); await rate(request, 'reviews_admin_read', 120);
 const params = new URL(request.url).searchParams;
 if (params.has('order')) return json(await reviewOrder(params.get('order')));
 const page = params.get('page') ?? '1';
 if (!/^[1-9]\d{0,4}$/.test(page)) throw new AppError(400, 'Halaman tidak valid.');
 return json(await adminReviews(params.get('status') ?? 'all', Number(page)));
});
export const POST = (request: Request) => api(async () => {
 originCheck(request); const actor = await reviewsOwner(request); await rate(request, 'reviews_admin_write', 60);
 const input = await body(request);
 switch (input.action) {
  case 'historical': return json(await addHistoricalReview(input, actor.userId), 201);
  case 'permission': return json(await recordReviewPermission(input, actor.userId));
  case 'request': return json(await requestReview(input.orderId, actor.userId));
  case 'revoke_request': return json(await revokeReviewRequest(input.orderId, actor.userId, input.reason));
  default: throw new AppError(400, 'Tindakan tidak dikenal.');
 }
});
