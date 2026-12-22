export interface CategoryDTO {
  id: number;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  iconKey: string;
  displayOrder: number;
  productCount?: number;
}

export interface ProductDTO {
  id: number;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  priceInr: number;
  compareAtPriceInr: number | null;
  specs: Record<string, string>;
  images: string[];
  visualKey: string;
  isFeatured: boolean;
  isBestSeller: boolean;
  ratingAvg: number;
  reviewCount: number;
  stockQty: number;
  lowStockThreshold: number;
  warehouseCode: string;
  createdAt: string;
}

export interface ReviewDTO {
  id: number;
  productId: number;
  productName?: string;
  productSlug?: string;
  reviewerName: string;
  rating: number;
  title: string;
  comment: string;
  trekRoute: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface UserProfileDTO {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: 'customer' | 'admin';
  createdAt?: string;
}

export interface AddressDTO {
  id: number;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface CartItemDTO {
  id: number;
  productId: number;
  quantity: number;
  product: {
    id: number;
    name: string;
    slug: string;
    sku: string;
    priceInr: number;
    compareAtPriceInr: number | null;
    images: string[];
    visualKey: string;
    stockQty: number;
    categoryName: string;
  };
}

export interface OrderItemDTO {
  id: number;
  productId: number | null;
  productName: string;
  productSku: string;
  unitPriceInr: number;
  quantity: number;
  lineTotalInr: number;
}

export interface PaymentDTO {
  id: number;
  gateway: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  amountPaise: number;
  currency: string;
  status: string;
  verifiedOnServer: boolean;
  createdAt: string;
}

export interface OrderDTO {
  id: number;
  orderNumber: string;
  userId: number;
  customerEmail?: string;
  customerName?: string;
  shippingSnapshot: {
    recipientName: string;
    phone: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  subtotalInr: number;
  discountInr: number;
  shippingInr: number;
  totalInr: number;
  couponCode: string | null;
  trackingNumber: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDTO[];
  payments: PaymentDTO[];
}

export interface AdminStatsDTO {
  totalRevenueInr: number;
  totalOrders: number;
  paidOrders: number;
  totalCustomers: number;
  totalProducts: number;
  lowStockCount: number;
  pendingOrdersCount: number;
  ordersByStatus: Array<{ status: string; count: number }>;
  revenueByCategory: Array<{ category: string; revenueInr: number }>;
}
