export type CampaignType = 'product' | 'shipping';
export type DiscountType = 'percentage' | 'fixed';
export type CampaignStatus = 'Draft' | 'Scheduled' | 'Active' | 'Ended' | 'Archived';
export type CampaignBannerConfig = {headline: string; subheadline: string; supportingText: string; ctaLabel: string; ctaHref: string};
export type CampaignConfig = {
 id: string; name: string; type: CampaignType; description: string; lifecycle: 'draft' | 'published' | 'archived';
 enabled: boolean; startsAt: number; endsAt: number; revision: number; globalRevision: string;
 discountType: DiscountType; discountValue: number; maximumDiscount: number | null; minimumPurchase: number;
 eligibility: 'all' | 'selected'; services: string[]; budget: number | null; oncePerCustomer: boolean;
 bannerType: 'none' | 'text' | 'image'; banner: CampaignBannerConfig; bannerAssetId: string | null;
};
export type CampaignSnapshot = {
 campaign_id: string; campaign_name: string; campaign_type: CampaignType; discount_type: DiscountType;
 discount_value: number; maximum_discount: number | null; minimum_purchase: number; revision: number;
 product_discount_amount: number; shipping_original: number; shipping_discount_amount: number;
 shipping_final: number; total_order_after_discount: number; reserved_until: number;
 services: string[]; eligible_products: string[]; quote_id: string | null; destination_id: number | null;
};
export type ShippingBenefit = {original: number; discount: number; final: number; quoteId: string; paymentMode: string};
export type PublicCampaign = {
 id?: string; name?: string; type?: CampaignType; discountType?: DiscountType; discountValue?: number;
 maximumDiscount?: number | null; minimumPurchase?: number; oncePerCustomer?: boolean;
 enabled?: boolean; active: boolean; startsAt: number | null; endsAt: number | null;
 excludedProductIds?: string[]; includedProductIds?: string[]; eligibility?: 'all' | 'selected';
 bannerType?: 'none' | 'text' | 'image'; banner?: CampaignBannerConfig; bannerAssetId?: string | null;
 budgetLimited?: boolean; redeemable?: boolean; next?: PublicCampaign | null;
};
