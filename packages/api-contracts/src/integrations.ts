/**
 * Typed External Integration Adapter Interfaces.
 *
 * NOTE: These define strictly typed contracts and mock implementations
 * for automated integration testing. Under Phase 1 policy, NO live paid
 * external service or API may be called or activated.
 */

// 1. Shopify Adapter Interface
export interface ShopifyProductInput {
  title: string;
  bodyHtml?: string;
  vendor?: string;
  productType?: string;
  variants: Array<{
    price: number;
    sku: string;
    inventoryQuantity?: number;
  }>;
}

export interface IShopifyAdapter {
  getStoreDetails(credentials: string): Promise<{ id: string; name: string; domain: string }>;
  publishProduct(credentials: string, product: ShopifyProductInput): Promise<{ externalId: string }>;
  updateInventory(credentials: string, variantId: string, quantity: number): Promise<{ success: boolean }>;
}

export class MockShopifyAdapter implements IShopifyAdapter {
  async getStoreDetails(credentials: string) {
    if (!credentials) throw new Error('Shopify credentials missing');
    return { id: 'mock-shop-123', name: 'Mock Shopify Store', domain: 'mock.myshopify.com' };
  }

  async publishProduct(credentials: string, product: ShopifyProductInput) {
    if (!credentials) throw new Error('Shopify credentials missing');
    return { externalId: `mock-product-${Date.now()}` };
  }

  async updateInventory(credentials: string, variantId: string, quantity: number) {
    if (!credentials) throw new Error('Shopify credentials missing');
    return { success: true };
  }
}

// 2. CJdropshipping Adapter Interface
export interface CJProductSearchResult {
  pid: string;
  productName: string;
  productPrice: number;
  productImage: string;
}

export interface ICJdropshippingAdapter {
  searchProducts(credentials: string, keyword: string): Promise<CJProductSearchResult[]>;
  createOrder(credentials: string, orderData: Record<string, unknown>): Promise<{ orderId: string; status: string }>;
}

export class MockCJdropshippingAdapter implements ICJdropshippingAdapter {
  async searchProducts(credentials: string, keyword: string) {
    if (!credentials) throw new Error('CJ credentials missing');
    return [
      {
        pid: 'cj-mock-1',
        productName: `Mock item for ${keyword}`,
        productPrice: 15.99,
        productImage: 'https://example.com/mock.jpg'
      }
    ];
  }

  async createOrder(credentials: string, orderData: Record<string, unknown>) {
    if (!credentials) throw new Error('CJ credentials missing');
    return { orderId: `cj-order-${Date.now()}`, status: 'MOCK_CONFIRMED' };
  }
}

// 3. AI Providers Adapter Interface
export interface AICompletionPrompt {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
}

export interface IAIProviderAdapter {
  generateText(prompt: AICompletionPrompt): Promise<{ text: string; tokenUsage: number }>;
  generateProductDescription(title: string, features: string[]): Promise<string>;
}

export class MockAIProviderAdapter implements IAIProviderAdapter {
  async generateText(prompt: AICompletionPrompt) {
    return {
      text: `[Mock AI Response for: ${prompt.userPrompt}]`,
      tokenUsage: 42
    };
  }

  async generateProductDescription(title: string, features: string[]) {
    return `Premium ${title}. Key highlights: ${features.join(', ')}.`;
  }
}

// 4. Marketing Platforms Adapter Interface
export interface MarketingCampaignInput {
  name: string;
  targetAudience: string;
  budgetMinor: number;
  creativeAssetUrls: string[];
}

export interface IMarketingPlatformAdapter {
  createDraftCampaign(credentials: string, campaign: MarketingCampaignInput): Promise<{ campaignId: string; status: 'DRAFT' }>;
  pauseCampaign(credentials: string, campaignId: string): Promise<{ success: boolean }>;
}

export class MockMarketingPlatformAdapter implements IMarketingPlatformAdapter {
  async createDraftCampaign(credentials: string, campaign: MarketingCampaignInput) {
    if (!credentials) throw new Error('Marketing platform credentials required');
    return { campaignId: `mkt-camp-${Date.now()}`, status: 'DRAFT' as const };
  }

  async pauseCampaign(credentials: string, campaignId: string) {
    if (!credentials) throw new Error('Marketing platform credentials required');
    return { success: true };
  }
}
