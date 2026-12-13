export type ReviewSource = 'order' | 'whatsapp' | 'instagram';
export type ReviewStatus = 'pending' | 'private' | 'published' | 'unpublished' | 'rejected';
export type PublicReview = {
 id: string; displayName: string; comment: string; rating: number | null;
 reviewedAt: number; verifiedPurchase: boolean; reply: string;
};
export type AdminReview = PublicReview & {
 orderId: string | null; source: ReviewSource; status: ReviewStatus;
 publicationConsent: boolean; consentBasis: string; consentAt: number | null;
 featuredPosition: number | null; hasEvidence: boolean; revision: number;
};
export type ReviewOrder = {
 id: string; validPurchase: boolean; delivered: boolean; deliverySource: string;
 contactConsent: boolean; contactBasis: string; deliveryBasis: string;
 deliveryRecordedAt: number | null; requestedAt: number | null;
 expiresAt: number | null; revoked: boolean; hasReview: boolean;
};
