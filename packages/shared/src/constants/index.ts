export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

export const DEFAULT_PERMISSIONS_BY_ROLE: Record<string, string[]> = {
  OWNER: ['*'],
  ADMIN: [
    'org:manage',
    'stores:manage',
    'approvals:review',
    'approvals:create',
    'activity:read',
    'settings:manage'
  ],
  MANAGER: [
    'stores:read',
    'stores:update',
    'approvals:review',
    'approvals:create',
    'activity:read'
  ],
  OPERATOR: [
    'stores:read',
    'approvals:create',
    'activity:read'
  ],
  VIEWER: [
    'stores:read',
    'activity:read'
  ]
};

export const ACTIONS_REQUIRING_APPROVAL = [
  'PRODUCT_PUBLISH',
  'PRODUCT_UNPUBLISH',
  'PRICE_CHANGE',
  'INVENTORY_CHANGE',
  'SOURCING_DECISION_APPROVE',
  'SUPPLIER_SELECTION_FINALIZE',
  'PURCHASE_ORDER_APPROVE',
  'PURCHASE_ORDER_SUBMIT_TO_SUPPLIER',
  'PURCHASE_ORDER_MODIFY_FINANCIALS',
  'INVENTORY_MANUAL_ADJUSTMENT',
  'WAREHOUSE_TRANSFER_APPROVE',
  'SUPPLIER_ORDER_CREATE',
  'SUPPLIER_ORDER_CANCEL',
  'CUSTOMER_MESSAGE_SEND',
  'MARKETING_PUBLISH',
  'STORE_INTEGRATION_UPDATE',
  'EXTERNAL_WRITE'
];

export const SUPPORTED_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CNY', 'CHF',
  'SGD', 'HKD', 'MXN', 'BRL', 'INR', 'AED', 'SEK', 'NOK', 'DKK', 'NZD'
] as const;

export const PROHIBITED_AUTOMATIC_ACTIONS = [
  'SPEND_MONEY',
  'PURCHASE_SUBSCRIPTION',
  'SUPPLIER_ORDER_PLACE',
  'ENABLE_PAID_SERVICE',
  'ISSUE_REFUND',
  'CHANGE_PAYMENT_DESTINATION',
  'DELETE_BUSINESS_DATA'
];
