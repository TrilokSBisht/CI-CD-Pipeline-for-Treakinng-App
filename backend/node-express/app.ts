import crypto from 'node:crypto';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import * as dotenv from 'dotenv';
import { z } from 'zod';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { db, pool } from '../../database/index.ts';
import {
  addresses,
  cartItems,
  categories,
  inventory,
  orderItems,
  orders,
  payments,
  products,
  reviews,
  users,
  wishlistItems,
} from '../../database/schema.ts';
import { ensureSeeded } from '../../database/ensure-seed.ts';
import { requireAdmin, requireAuth, type AuthRequest } from './middleware/auth.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);
const IS_PROD = process.env['NODE_ENV'] === 'production';

// Ephemeral in-memory fallback signing secret strictly for Razorpay test-mode simulation when env var is unset
const EPHEMERAL_SANDBOX_SECRET = crypto.randomBytes(32).toString('hex');

function getRazorpayConfig() {
  const keyId = (process.env['RAZORPAY_KEY_ID'] ?? '').trim();
  const keySecret = (process.env['RAZORPAY_KEY_SECRET'] ?? '').trim();
  const isLiveTestConfigured = keyId.length > 0 && keySecret.length > 0;
  return {
    keyId: isLiveTestConfigured ? keyId : 'rzp_test_sandbox_zanskar',
    keySecret: isLiveTestConfigured ? keySecret : EPHEMERAL_SANDBOX_SECRET,
    isLiveTestConfigured,
  };
}

const COUPONS: Record<string, { percent: number; maxDiscountInr: number; minSubtotalInr: number; label: string }> = {
  TRAIL15: { percent: 15, maxDiscountInr: 2500, minSubtotalInr: 3000, label: '15% off up to ₹2,500' },
  SUMMIT10: { percent: 10, maxDiscountInr: 1800, minSubtotalInr: 1500, label: '10% off up to ₹1,800' },
  HIMALAYA500: { percent: 0, maxDiscountInr: 500, minSubtotalInr: 5000, label: 'Flat ₹500 off above ₹5,000' },
};

function computePricing(subtotalInr: number, couponCode?: string | null) {
  let discountInr = 0;
  let appliedCoupon: string | null = null;
  const normalized = (couponCode ?? '').trim().toUpperCase();
  if (normalized && COUPONS[normalized]) {
    const rule = COUPONS[normalized]!;
    if (subtotalInr >= rule.minSubtotalInr) {
      if (rule.percent > 0) {
        discountInr = Math.min(Math.round((subtotalInr * rule.percent) / 100), rule.maxDiscountInr);
      } else {
        discountInr = rule.maxDiscountInr;
      }
      appliedCoupon = normalized;
    }
  }
  const taxable = Math.max(0, subtotalInr - discountInr);
  const shippingInr = taxable === 0 || taxable >= 4999 ? 0 : 199;
  const totalInr = taxable + shippingInr;
  return { subtotalInr, discountInr, shippingInr, totalInr, appliedCoupon };
}

function signRazorpayPayload(razorpayOrderId: string, razorpayPaymentId: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeImageUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    // Reject invalid URLs
  }
  return '';
}

function parseIntParam(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

app.use(express.json({ limit: '1mb' }));

// Security headers suitable for preview iframe & API
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// ==========================================
// 1. HEALTH & READINESS ENDPOINTS
// ==========================================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'zanskar-gear-api', timestamp: new Date().toISOString() });
});

app.get('/api/ready', async (_req: Request, res: Response) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ready', database: 'connected' });
  } catch (err) {
    console.error('Readiness check failed:', err);
    res.status(503).json({ status: 'unavailable', database: 'disconnected' });
  }
});

// ==========================================
// 2. PUBLIC CATALOG & REVIEWS
// ==========================================
app.get('/api/categories', async (_req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        description: categories.description,
        imageUrl: categories.imageUrl,
        iconKey: categories.iconKey,
        displayOrder: categories.displayOrder,
        productCount: sql<number>`count(${products.id})::int`,
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(asc(categories.displayOrder), asc(categories.name));
    res.json({ categories: rows });
  } catch (error) {
    console.error('Failed to fetch categories:', error);
    res.status(500).json({ error: 'Unable to load categories right now.' });
  }
});

app.get('/api/products', async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const categorySlug = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const minPrice = req.query['minPrice'] !== undefined ? Number(req.query['minPrice']) : null;
    const maxPrice = req.query['maxPrice'] !== undefined ? Number(req.query['maxPrice']) : null;
    const featured = req.query['featured'] === 'true';
    const bestSeller = req.query['bestSeller'] === 'true';
    const sort = typeof req.query['sort'] === 'string' ? req.query['sort'] : 'featured';

    const conditions = [];
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(products.name, pattern),
          ilike(products.description, pattern),
          ilike(products.sku, pattern),
          ilike(categories.name, pattern),
        ),
      );
    }
    if (categorySlug && categorySlug !== 'all') {
      conditions.push(eq(categories.slug, categorySlug));
    }
    if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
      conditions.push(gte(products.priceInr, Math.floor(minPrice)));
    }
    if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice > 0) {
      conditions.push(lte(products.priceInr, Math.ceil(maxPrice)));
    }
    if (featured) {
      conditions.push(eq(products.isFeatured, true));
    }
    if (bestSeller) {
      conditions.push(eq(products.isBestSeller, true));
    }

    let orderByClause = [desc(products.isFeatured), desc(products.isBestSeller), desc(products.createdAt)];
    if (sort === 'price_asc') orderByClause = [asc(products.priceInr)];
    else if (sort === 'price_desc') orderByClause = [desc(products.priceInr)];
    else if (sort === 'rating') orderByClause = [desc(products.ratingAvg), desc(products.reviewCount)];
    else if (sort === 'newest') orderByClause = [desc(products.createdAt)];

    const rows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        name: products.name,
        slug: products.slug,
        sku: products.sku,
        description: products.description,
        priceInr: products.priceInr,
        compareAtPriceInr: products.compareAtPriceInr,
        specs: products.specs,
        images: products.images,
        visualKey: products.visualKey,
        isFeatured: products.isFeatured,
        isBestSeller: products.isBestSeller,
        ratingAvg: products.ratingAvg,
        reviewCount: products.reviewCount,
        stockQty: sql<number>`COALESCE(${inventory.stockQty}, 0)::int`,
        lowStockThreshold: sql<number>`COALESCE(${inventory.lowStockThreshold}, 5)::int`,
        warehouseCode: sql<string>`COALESCE(${inventory.warehouseCode}, 'IN-DEL-01')`,
        createdAt: products.createdAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(inventory, eq(inventory.productId, products.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(...orderByClause);

    res.json({
      products: rows.map((r) => ({
        ...r,
        ratingAvg: Number(r.ratingAvg),
      })),
    });
  } catch (error) {
    console.error('Failed to fetch products:', error);
    res.status(500).json({ error: 'Unable to load products right now.' });
  }
});

app.get('/api/products/:slug', async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const slug = String(req.params['slug'] ?? '').trim();
    if (!slug) {
      res.status(400).json({ error: 'Invalid product identifier.' });
      return;
    }

    const rows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        name: products.name,
        slug: products.slug,
        sku: products.sku,
        description: products.description,
        priceInr: products.priceInr,
        compareAtPriceInr: products.compareAtPriceInr,
        specs: products.specs,
        images: products.images,
        visualKey: products.visualKey,
        isFeatured: products.isFeatured,
        isBestSeller: products.isBestSeller,
        ratingAvg: products.ratingAvg,
        reviewCount: products.reviewCount,
        stockQty: sql<number>`COALESCE(${inventory.stockQty}, 0)::int`,
        lowStockThreshold: sql<number>`COALESCE(${inventory.lowStockThreshold}, 5)::int`,
        warehouseCode: sql<string>`COALESCE(${inventory.warehouseCode}, 'IN-DEL-01')`,
        createdAt: products.createdAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(inventory, eq(inventory.productId, products.id))
      .where(eq(products.slug, slug))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const product = rows[0]!;
    const productReviews = await db
      .select({
        id: reviews.id,
        productId: reviews.productId,
        reviewerName: reviews.reviewerName,
        rating: reviews.rating,
        title: reviews.title,
        comment: reviews.comment,
        trekRoute: reviews.trekRoute,
        verifiedPurchase: reviews.verifiedPurchase,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .where(eq(reviews.productId, product.id))
      .orderBy(desc(reviews.createdAt));

    res.json({
      product: { ...product, ratingAvg: Number(product.ratingAvg) },
      reviews: productReviews,
    });
  } catch (error) {
    console.error('Failed to fetch product detail:', error);
    res.status(500).json({ error: 'Unable to load product details.' });
  }
});

app.get('/api/reviews/featured', async (_req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({
        id: reviews.id,
        productId: reviews.productId,
        productName: products.name,
        productSlug: products.slug,
        reviewerName: reviews.reviewerName,
        rating: reviews.rating,
        title: reviews.title,
        comment: reviews.comment,
        trekRoute: reviews.trekRoute,
        verifiedPurchase: reviews.verifiedPurchase,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .innerJoin(products, eq(reviews.productId, products.id))
      .orderBy(desc(reviews.rating), desc(reviews.createdAt))
      .limit(6);
    res.json({ reviews: rows });
  } catch (error) {
    console.error('Failed to fetch reviews:', error);
    res.status(500).json({ error: 'Unable to load reviews.' });
  }
});

app.post('/api/coupons/validate', (req: Request, res: Response) => {
  const schema = z.object({
    code: z.string().min(1).max(32),
    subtotalInr: z.number().int().min(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid coupon code.' });
    return;
  }
  const code = parsed.data.code.trim().toUpperCase();
  const rule = COUPONS[code];
  if (!rule) {
    res.status(404).json({ error: 'Coupon code not recognised.' });
    return;
  }
  if (parsed.data.subtotalInr < rule.minSubtotalInr) {
    res.status(400).json({
      error: `Minimum cart subtotal of ₹${rule.minSubtotalInr.toLocaleString('en-IN')} required for ${code}.`,
    });
    return;
  }
  const pricing = computePricing(parsed.data.subtotalInr, code);
  res.json({
    valid: true,
    code,
    label: rule.label,
    discountInr: pricing.discountInr,
  });
});

// ==========================================
// 3. AUTHENTICATED USER PROFILE & ADDRESSES
// ==========================================
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({ user: req.dbUser });
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(100),
    phone: z.string().trim().max(20),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name and phone number.' });
    return;
  }
  try {
    const updated = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: 'Could not update profile.' });
  }
});

app.get('/api/addresses', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, req.dbUser!.id))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
    res.json({ addresses: rows });
  } catch (error) {
    console.error('Failed to load addresses:', error);
    res.status(500).json({ error: 'Unable to load saved addresses.' });
  }
});

const addressSchema = z.object({
  label: z.string().trim().min(1).max(30).default('Home'),
  recipientName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(16),
  line1: z.string().trim().min(4).max(200),
  line2: z.string().trim().max(200).optional().default(''),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code'),
  isDefault: z.boolean().optional().default(false),
});

app.post('/api/addresses', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = addressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid address details.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const inserted = await db.transaction(async (tx) => {
      if (parsed.data.isDefault) {
        await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      }
      const existingCount = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(addresses)
        .where(eq(addresses.userId, userId));
      const makeDefault = parsed.data.isDefault || (existingCount[0]?.total ?? 0) === 0;
      const rows = await tx
        .insert(addresses)
        .values({
          userId,
          label: parsed.data.label,
          recipientName: parsed.data.recipientName,
          phone: parsed.data.phone,
          line1: parsed.data.line1,
          line2: parsed.data.line2,
          city: parsed.data.city,
          state: parsed.data.state,
          pincode: parsed.data.pincode,
          isDefault: makeDefault,
        })
        .returning();
      return rows[0]!;
    });
    res.status(201).json({ address: inserted });
  } catch (error) {
    console.error('Failed to save address:', error);
    res.status(500).json({ error: 'Unable to save address.' });
  }
});

app.delete('/api/addresses/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseIntParam(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid address ID.' });
    return;
  }
  try {
    const deleted = await db
      .delete(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, req.dbUser!.id)))
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Address not found.' });
      return;
    }
    res.json({ deletedId: id });
  } catch (error) {
    console.error('Failed to delete address:', error);
    res.status(500).json({ error: 'Unable to delete address.' });
  }
});

// ==========================================
// 4. CART & WISHLIST
// ==========================================
async function fetchUserCart(userId: number) {
  const rows = await db
    .select({
      id: cartItems.id,
      productId: cartItems.productId,
      quantity: cartItems.quantity,
      name: products.name,
      slug: products.slug,
      sku: products.sku,
      priceInr: products.priceInr,
      compareAtPriceInr: products.compareAtPriceInr,
      images: products.images,
      visualKey: products.visualKey,
      stockQty: sql<number>`COALESCE(${inventory.stockQty}, 0)::int`,
      categoryName: categories.name,
    })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(cartItems.createdAt));

  return rows.map((r) => ({
    id: r.id,
    productId: r.productId,
    quantity: r.quantity,
    product: {
      id: r.productId,
      name: r.name,
      slug: r.slug,
      sku: r.sku,
      priceInr: r.priceInr,
      compareAtPriceInr: r.compareAtPriceInr,
      images: r.images,
      visualKey: r.visualKey,
      stockQty: r.stockQty,
      categoryName: r.categoryName,
    },
  }));
}

app.get('/api/cart', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const items = await fetchUserCart(req.dbUser!.id);
    res.json({ items });
  } catch (error) {
    console.error('Failed to load cart:', error);
    res.status(500).json({ error: 'Unable to load shopping cart.' });
  }
});

app.post('/api/cart', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    productId: z.number().int().positive(),
    quantity: z.number().int().min(1).max(20).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item payload.' });
    return;
  }
  try {
    const inv = await db
      .select({ stockQty: inventory.stockQty })
      .from(inventory)
      .where(eq(inventory.productId, parsed.data.productId))
      .limit(1);
    const stockQty = inv[0]?.stockQty ?? 0;
    if (stockQty <= 0) {
      res.status(400).json({ error: 'This item is currently out of stock.' });
      return;
    }

    const existing = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.userId, req.dbUser!.id), eq(cartItems.productId, parsed.data.productId)))
      .limit(1);

    const nextQty = Math.min(stockQty, (existing[0]?.quantity ?? 0) + parsed.data.quantity);
    await db
      .insert(cartItems)
      .values({
        userId: req.dbUser!.id,
        productId: parsed.data.productId,
        quantity: nextQty,
      })
      .onConflictDoUpdate({
        target: [cartItems.userId, cartItems.productId],
        set: { quantity: nextQty, updatedAt: new Date() },
      });

    const items = await fetchUserCart(req.dbUser!.id);
    res.json({ items });
  } catch (error) {
    console.error('Failed to update cart:', error);
    res.status(500).json({ error: 'Could not add item to cart.' });
  }
});

app.post('/api/cart/merge', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    items: z.array(z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(20) })).max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid merge payload.' });
    return;
  }
  try {
    for (const entry of parsed.data.items) {
      const inv = await db
        .select({ stockQty: inventory.stockQty })
        .from(inventory)
        .where(eq(inventory.productId, entry.productId))
        .limit(1);
      const stockQty = inv[0]?.stockQty ?? 0;
      if (stockQty <= 0) continue;
      const existing = await db
        .select()
        .from(cartItems)
        .where(and(eq(cartItems.userId, req.dbUser!.id), eq(cartItems.productId, entry.productId)))
        .limit(1);
      const qty = Math.min(stockQty, Math.max(entry.quantity, (existing[0]?.quantity ?? 0)));
      await db
        .insert(cartItems)
        .values({ userId: req.dbUser!.id, productId: entry.productId, quantity: qty })
        .onConflictDoUpdate({
          target: [cartItems.userId, cartItems.productId],
          set: { quantity: qty, updatedAt: new Date() },
        });
    }
    const items = await fetchUserCart(req.dbUser!.id);
    res.json({ items });
  } catch (error) {
    console.error('Failed to merge cart:', error);
    res.status(500).json({ error: 'Could not sync cart items.' });
  }
});

app.patch('/api/cart/:productId', requireAuth, async (req: AuthRequest, res: Response) => {
  const productId = parseIntParam(req.params['productId']);
  const schema = z.object({ quantity: z.number().int().min(0).max(20) });
  const parsed = schema.safeParse(req.body);
  if (!productId || !parsed.success) {
    res.status(400).json({ error: 'Invalid quantity.' });
    return;
  }
  try {
    if (parsed.data.quantity === 0) {
      await db
        .delete(cartItems)
        .where(and(eq(cartItems.userId, req.dbUser!.id), eq(cartItems.productId, productId)));
    } else {
      const inv = await db
        .select({ stockQty: inventory.stockQty })
        .from(inventory)
        .where(eq(inventory.productId, productId))
        .limit(1);
      const stockQty = inv[0]?.stockQty ?? 0;
      const clamped = Math.min(Math.max(1, stockQty), parsed.data.quantity);
      await db
        .update(cartItems)
        .set({ quantity: clamped, updatedAt: new Date() })
        .where(and(eq(cartItems.userId, req.dbUser!.id), eq(cartItems.productId, productId)));
    }
    const items = await fetchUserCart(req.dbUser!.id);
    res.json({ items });
  } catch (error) {
    console.error('Failed to update cart quantity:', error);
    res.status(500).json({ error: 'Could not update quantity.' });
  }
});

app.delete('/api/cart/:productId', requireAuth, async (req: AuthRequest, res: Response) => {
  const productId = parseIntParam(req.params['productId']);
  if (!productId) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  try {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.userId, req.dbUser!.id), eq(cartItems.productId, productId)));
    const items = await fetchUserCart(req.dbUser!.id);
    res.json({ items });
  } catch (error) {
    console.error('Failed to remove cart item:', error);
    res.status(500).json({ error: 'Could not remove item.' });
  }
});

app.get('/api/wishlist', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        name: products.name,
        slug: products.slug,
        sku: products.sku,
        description: products.description,
        priceInr: products.priceInr,
        compareAtPriceInr: products.compareAtPriceInr,
        specs: products.specs,
        images: products.images,
        visualKey: products.visualKey,
        isFeatured: products.isFeatured,
        isBestSeller: products.isBestSeller,
        ratingAvg: products.ratingAvg,
        reviewCount: products.reviewCount,
        stockQty: sql<number>`COALESCE(${inventory.stockQty}, 0)::int`,
        lowStockThreshold: sql<number>`COALESCE(${inventory.lowStockThreshold}, 5)::int`,
        warehouseCode: sql<string>`COALESCE(${inventory.warehouseCode}, 'IN-DEL-01')`,
        createdAt: products.createdAt,
      })
      .from(wishlistItems)
      .innerJoin(products, eq(wishlistItems.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(inventory, eq(inventory.productId, products.id))
      .where(eq(wishlistItems.userId, req.dbUser!.id))
      .orderBy(desc(wishlistItems.createdAt));

    res.json({
      items: rows.map((r) => ({ ...r, ratingAvg: Number(r.ratingAvg) })),
    });
  } catch (error) {
    console.error('Failed to load wishlist:', error);
    res.status(500).json({ error: 'Unable to load wishlist.' });
  }
});

app.post('/api/wishlist/:productId', requireAuth, async (req: AuthRequest, res: Response) => {
  const productId = parseIntParam(req.params['productId']);
  if (!productId) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  try {
    await db
      .insert(wishlistItems)
      .values({ userId: req.dbUser!.id, productId })
      .onConflictDoNothing();
    res.status(201).json({ productId, wishlisted: true });
  } catch (error) {
    console.error('Failed to add wishlist item:', error);
    res.status(500).json({ error: 'Could not save to wishlist.' });
  }
});

app.delete('/api/wishlist/:productId', requireAuth, async (req: AuthRequest, res: Response) => {
  const productId = parseIntParam(req.params['productId']);
  if (!productId) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  try {
    await db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.userId, req.dbUser!.id), eq(wishlistItems.productId, productId)));
    res.json({ productId, wishlisted: false });
  } catch (error) {
    console.error('Failed to remove wishlist item:', error);
    res.status(500).json({ error: 'Could not remove from wishlist.' });
  }
});

// ==========================================
// 5. REVIEWS
// ==========================================
app.post('/api/products/:id/reviews', requireAuth, async (req: AuthRequest, res: Response) => {
  const productId = parseIntParam(req.params['id']);
  const schema = z.object({
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().min(3).max(120),
    comment: z.string().trim().min(10).max(1200),
    trekRoute: z.string().trim().max(120).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!productId || !parsed.success) {
    res.status(400).json({ error: parsed.success ? 'Invalid product ID.' : parsed.error.issues[0]?.message ?? 'Invalid review.' });
    return;
  }
  try {
    const productExists = await db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
    if (productExists.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const deliveredOrders = await db
      .select({ id: orders.id })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(and(eq(orders.userId, req.dbUser!.id), eq(orderItems.productId, productId), eq(orders.paymentStatus, 'PAID')))
      .limit(1);

    const reviewerName = req.dbUser!.fullName || req.dbUser!.email.split('@')[0] || 'Verified Trekker';

    const created = await db.transaction(async (tx) => {
      const rows = await tx
        .insert(reviews)
        .values({
          productId,
          userId: req.dbUser!.id,
          reviewerName,
          rating: parsed.data.rating,
          title: parsed.data.title,
          comment: parsed.data.comment,
          trekRoute: parsed.data.trekRoute,
          verifiedPurchase: deliveredOrders.length > 0,
        })
        .returning();

      const stats = await tx
        .select({
          avg: sql<string>`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0.00)::text`,
          total: sql<number>`count(*)::int`,
        })
        .from(reviews)
        .where(eq(reviews.productId, productId));

      await tx
        .update(products)
        .set({
          ratingAvg: stats[0]?.avg ?? '0.00',
          reviewCount: stats[0]?.total ?? 0,
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId));

      return rows[0]!;
    });

    res.status(201).json({ review: created });
  } catch (error) {
    console.error('Failed to submit review:', error);
    res.status(500).json({ error: 'Could not submit review.' });
  }
});

// ==========================================
// 6. ORDERS & RAZORPAY PAYMENT VERIFICATION
// ==========================================
async function hydrateOrders(orderRows: Array<typeof orders.$inferSelect>) {
  if (orderRows.length === 0) return [];
  const ids = orderRows.map((o) => o.id);
  const itemsRows = await db.select().from(orderItems).where(inArray(orderItems.orderId, ids));
  const paymentRows = await db.select().from(payments).where(inArray(payments.orderId, ids));

  const itemsByOrder = new Map<number, typeof itemsRows>();
  for (const item of itemsRows) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }
  const paymentsByOrder = new Map<number, typeof paymentRows>();
  for (const pay of paymentRows) {
    const list = paymentsByOrder.get(pay.orderId) ?? [];
    list.push(pay);
    paymentsByOrder.set(pay.orderId, list);
  }

  return orderRows.map((o) => ({
    ...o,
    items: itemsByOrder.get(o.id) ?? [],
    payments: (paymentsByOrder.get(o.id) ?? []).map((p) => ({
      id: p.id,
      gateway: p.gateway,
      razorpayOrderId: p.razorpayOrderId,
      razorpayPaymentId: p.razorpayPaymentId,
      amountPaise: p.amountPaise,
      currency: p.currency,
      status: p.status,
      verifiedOnServer: p.verifiedOnServer,
      createdAt: p.createdAt,
    })),
  }));
}

app.get('/api/orders', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, req.dbUser!.id))
      .orderBy(desc(orders.createdAt));
    const hydrated = await hydrateOrders(rows);
    res.json({ orders: hydrated });
  } catch (error) {
    console.error('Failed to load orders:', error);
    res.status(500).json({ error: 'Unable to load order history.' });
  }
});

app.get('/api/orders/:orderNumber', requireAuth, async (req: AuthRequest, res: Response) => {
  const orderNumber = String(req.params['orderNumber'] ?? '').trim();
  try {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = rows[0]!;
    if (order.userId !== req.dbUser!.id && req.dbUser!.role !== 'admin') {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const hydrated = await hydrateOrders([order]);
    res.json({ order: hydrated[0] });
  } catch (error) {
    console.error('Failed to load order:', error);
    res.status(500).json({ error: 'Unable to load order details.' });
  }
});

const createOrderSchema = z.object({
  paymentMethod: z.enum(['RAZORPAY', 'COD']),
  couponCode: z.string().trim().max(32).optional().nullable(),
  notes: z.string().trim().max(300).optional().default(''),
  shippingAddress: z.object({
    recipientName: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(8).max(16),
    line1: z.string().trim().min(4).max(200),
    line2: z.string().trim().max(200).optional().default(''),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code'),
  }),
  addressId: z.number().int().positive().optional().nullable(),
});

app.post('/api/orders', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid checkout details.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const cart = await fetchUserCart(userId);
    if (cart.length === 0) {
      res.status(400).json({ error: 'Your shopping cart is empty.' });
      return;
    }

    // Recompute prices strictly from authoritative PostgreSQL product & inventory records
    const productIds = cart.map((c) => c.productId);
    const dbProducts = await db
      .select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        priceInr: products.priceInr,
        stockQty: sql<number>`COALESCE(${inventory.stockQty}, 0)::int`,
      })
      .from(products)
      .leftJoin(inventory, eq(inventory.productId, products.id))
      .where(inArray(products.id, productIds));

    const prodMap = new Map(dbProducts.map((p) => [p.id, p]));
    let subtotalInr = 0;
    const computedItems: Array<{
      productId: number;
      productName: string;
      productSku: string;
      unitPriceInr: number;
      quantity: number;
      lineTotalInr: number;
    }> = [];

    for (const c of cart) {
      const prod = prodMap.get(c.productId);
      if (!prod) {
        res.status(400).json({ error: 'One of the products in your cart is no longer available.' });
        return;
      }
      if (c.quantity > prod.stockQty) {
        res.status(400).json({ error: `Only ${prod.stockQty} units left for ${prod.name}.` });
        return;
      }
      const lineTotal = prod.priceInr * c.quantity;
      subtotalInr += lineTotal;
      computedItems.push({
        productId: prod.id,
        productName: prod.name,
        productSku: prod.sku,
        unitPriceInr: prod.priceInr,
        quantity: c.quantity,
        lineTotalInr: lineTotal,
      });
    }

    const pricing = computePricing(subtotalInr, parsed.data.couponCode);
    const amountPaise = pricing.totalInr * 100;
    const orderNumber = `ZG-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const rzpConfig = getRazorpayConfig();
    let razorpayOrderId: string | null = null;

    if (parsed.data.paymentMethod === 'RAZORPAY') {
      if (rzpConfig.isLiveTestConfigured) {
        const basicAuth = Buffer.from(`${rzpConfig.keyId}:${rzpConfig.keySecret}`).toString('base64');
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: orderNumber,
            notes: { userId: String(userId) },
          }),
        });
        if (!rzpRes.ok) {
          console.error('Razorpay order creation failed:', rzpRes.status);
          res.status(502).json({ error: 'Payment gateway could not initialise order. Please retry.' });
          return;
        }
        const rzpJson = (await rzpRes.json()) as { id: string };
        razorpayOrderId = rzpJson.id;
      } else {
        razorpayOrderId = `order_test_${crypto.randomBytes(7).toString('hex')}`;
      }
    }

    const created = await db.transaction(async (tx) => {
      const orderRows = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId,
          addressId: parsed.data.addressId ?? null,
          shippingSnapshot: parsed.data.shippingAddress,
          status: parsed.data.paymentMethod === 'COD' ? 'CONFIRMED' : 'PLACED',
          paymentStatus: 'PENDING',
          paymentMethod: parsed.data.paymentMethod,
          subtotalInr: pricing.subtotalInr,
          discountInr: pricing.discountInr,
          shippingInr: pricing.shippingInr,
          totalInr: pricing.totalInr,
          couponCode: pricing.appliedCoupon,
          trackingNumber: parsed.data.paymentMethod === 'COD' ? `DLV${crypto.randomBytes(4).toString('hex').toUpperCase()}` : null,
          notes: parsed.data.notes || null,
        })
        .returning();

      const order = orderRows[0]!;

      for (const item of computedItems) {
        await tx.insert(orderItems).values({
          orderId: order.id,
          ...item,
        });
      }

      if (parsed.data.paymentMethod === 'COD') {
        for (const item of computedItems) {
          await tx
            .update(inventory)
            .set({
              stockQty: sql`GREATEST(0, ${inventory.stockQty} - ${item.quantity})`,
              updatedAt: new Date(),
            })
            .where(eq(inventory.productId, item.productId));
        }
        await tx.insert(payments).values({
          orderId: order.id,
          gateway: 'COD',
          amountPaise,
          currency: 'INR',
          status: 'COD_PENDING',
          verifiedOnServer: false,
        });
        await tx.delete(cartItems).where(eq(cartItems.userId, userId));
      } else {
        await tx.insert(payments).values({
          orderId: order.id,
          gateway: 'RAZORPAY',
          razorpayOrderId,
          amountPaise,
          currency: 'INR',
          status: 'CREATED',
          verifiedOnServer: false,
        });
      }

      return order;
    });

    const hydrated = await hydrateOrders([created]);
    res.status(201).json({
      order: hydrated[0],
      razorpay:
        parsed.data.paymentMethod === 'RAZORPAY'
          ? {
              keyId: rzpConfig.keyId,
              orderId: razorpayOrderId,
              amountPaise,
              currency: 'INR',
              mode: rzpConfig.isLiveTestConfigured ? 'live_test' : 'sandbox_test',
            }
          : null,
    });
  } catch (error) {
    console.error('Failed to create order:', error);
    res.status(500).json({ error: 'Unable to place order right now.' });
  }
});

// Strictly sandbox test helper so users can exercise real HMAC-SHA256 verification before entering Razorpay API keys
app.post('/api/payments/razorpay/sandbox-complete', requireAuth, async (req: AuthRequest, res: Response) => {
  const rzpConfig = getRazorpayConfig();
  if (rzpConfig.isLiveTestConfigured) {
    res.status(403).json({ error: 'Sandbox helper is disabled when live Razorpay keys are configured.' });
    return;
  }
  const schema = z.object({
    orderNumber: z.string().min(3),
    razorpayOrderId: z.string().min(3),
    simulateFailure: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sandbox request.' });
    return;
  }
  try {
    const orderRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.orderNumber, parsed.data.orderNumber), eq(orders.userId, req.dbUser!.id)))
      .limit(1);
    if (orderRows.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const paymentId = `pay_test_${crypto.randomBytes(7).toString('hex')}`;
    const signature = parsed.data.simulateFailure
      ? 'invalid_tampered_signature_0000'
      : signRazorpayPayload(parsed.data.razorpayOrderId, paymentId, rzpConfig.keySecret);

    res.json({
      razorpay_order_id: parsed.data.razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    });
  } catch (error) {
    console.error('Sandbox signing error:', error);
    res.status(500).json({ error: 'Failed to prepare test signature.' });
  }
});

app.post('/api/payments/razorpay/verify', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    orderNumber: z.string().min(3),
    razorpay_order_id: z.string().min(3),
    razorpay_payment_id: z.string().min(3),
    razorpay_signature: z.string().min(10),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing Razorpay verification fields.' });
    return;
  }

  try {
    const userId = req.dbUser!.id;
    const orderRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.orderNumber, parsed.data.orderNumber), eq(orders.userId, userId)))
      .limit(1);

    if (orderRows.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = orderRows[0]!;
    if (order.paymentStatus === 'PAID') {
      const hydrated = await hydrateOrders([order]);
      res.json({ verified: true, order: hydrated[0] });
      return;
    }

    const payRows = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, order.id), eq(payments.razorpayOrderId, parsed.data.razorpay_order_id)))
      .limit(1);

    if (payRows.length === 0) {
      res.status(400).json({ error: 'Payment record mismatch for this order.' });
      return;
    }

    const rzpConfig = getRazorpayConfig();
    const expectedSignature = signRazorpayPayload(
      parsed.data.razorpay_order_id,
      parsed.data.razorpay_payment_id,
      rzpConfig.keySecret,
    );

    const isValid = safeCompareHex(expectedSignature, parsed.data.razorpay_signature);
    if (!isValid) {
      await db
        .update(payments)
        .set({
          razorpayPaymentId: parsed.data.razorpay_payment_id,
          razorpaySignature: parsed.data.razorpay_signature,
          status: 'FAILED',
          verifiedOnServer: false,
        })
        .where(eq(payments.id, payRows[0]!.id));
      await db
        .update(orders)
        .set({ paymentStatus: 'FAILED', updatedAt: new Date() })
        .where(eq(orders.id, order.id));
      res.status(400).json({ error: 'Payment signature verification failed. Order remains unpaid.' });
      return;
    }

    const trackingNumber = `DLV${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    await db.transaction(async (tx) => {
      await tx
        .update(payments)
        .set({
          razorpayPaymentId: parsed.data.razorpay_payment_id,
          razorpaySignature: parsed.data.razorpay_signature,
          status: 'VERIFIED',
          verifiedOnServer: true,
        })
        .where(eq(payments.id, payRows[0]!.id));

      await tx
        .update(orders)
        .set({
          paymentStatus: 'PAID',
          status: 'CONFIRMED',
          trackingNumber,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      for (const item of items) {
        if (item.productId) {
          await tx
            .update(inventory)
            .set({
              stockQty: sql`GREATEST(0, ${inventory.stockQty} - ${item.quantity})`,
              updatedAt: new Date(),
            })
            .where(eq(inventory.productId, item.productId));
        }
      }

      await tx.delete(cartItems).where(eq(cartItems.userId, userId));
    });

    const updatedRows = await db.select().from(orders).where(eq(orders.id, order.id)).limit(1);
    const hydrated = await hydrateOrders(updatedRows);
    res.json({ verified: true, order: hydrated[0] });
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({ error: 'Unable to verify payment signature.' });
  }
});

// ==========================================
// 7. ADMIN DASHBOARD ROUTES
// ==========================================
app.get('/api/admin/stats', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const [orderTotals, custCount, prodCount, lowStock, statusRows, revByCat] = await Promise.all([
      db
        .select({
          totalOrders: sql<number>`count(*)::int`,
          paidOrders: sql<number>`count(*) FILTER (WHERE ${orders.paymentStatus} = 'PAID')::int`,
          pendingOrders: sql<number>`count(*) FILTER (WHERE ${orders.status} IN ('PLACED', 'CONFIRMED', 'PACKED'))::int`,
          totalRevenueInr: sql<number>`COALESCE(SUM(${orders.totalInr}) FILTER (WHERE ${orders.status} <> 'CANCELLED'), 0)::int`,
        })
        .from(orders),
      db.select({ total: sql<number>`count(*)::int` }).from(users),
      db.select({ total: sql<number>`count(*)::int` }).from(products),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(inventory)
        .where(sql`${inventory.stockQty} <= ${inventory.lowStockThreshold}`),
      db
        .select({
          status: orders.status,
          count: sql<number>`count(*)::int`,
        })
        .from(orders)
        .groupBy(orders.status),
      db
        .select({
          category: categories.name,
          revenueInr: sql<number>`COALESCE(SUM(${orderItems.lineTotalInr}), 0)::int`,
        })
        .from(categories)
        .leftJoin(products, eq(products.categoryId, categories.id))
        .leftJoin(orderItems, eq(orderItems.productId, products.id))
        .groupBy(categories.name)
        .orderBy(sql`COALESCE(SUM(${orderItems.lineTotalInr}), 0) DESC`),
    ]);

    res.json({
      stats: {
        totalRevenueInr: orderTotals[0]?.totalRevenueInr ?? 0,
        totalOrders: orderTotals[0]?.totalOrders ?? 0,
        paidOrders: orderTotals[0]?.paidOrders ?? 0,
        pendingOrdersCount: orderTotals[0]?.pendingOrders ?? 0,
        totalCustomers: custCount[0]?.total ?? 0,
        totalProducts: prodCount[0]?.total ?? 0,
        lowStockCount: lowStock[0]?.total ?? 0,
        ordersByStatus: statusRows,
        revenueByCategory: revByCat,
      },
    });
  } catch (error) {
    console.error('Failed to load admin stats:', error);
    res.status(500).json({ error: 'Unable to load store statistics.' });
  }
});

const productUpsertSchema = z.object({
  categoryId: z.number().int().positive(),
  name: z.string().trim().min(2).max(160),
  sku: z.string().trim().min(2).max(40),
  description: z.string().trim().min(10).max(2500),
  priceInr: z.number().int().min(1).max(500000),
  compareAtPriceInr: z.number().int().min(1).max(600000).nullable().optional(),
  images: z.array(z.string()).max(6).optional().default([]),
  visualKey: z.string().trim().max(40).optional().default(''),
  specs: z.record(z.string(), z.string()).optional().default({}),
  isFeatured: z.boolean().optional().default(false),
  isBestSeller: z.boolean().optional().default(false),
  stockQty: z.number().int().min(0).max(100000).optional().default(15),
  lowStockThreshold: z.number().int().min(0).max(500).optional().default(5),
  warehouseCode: z.string().trim().max(30).optional().default('IN-DEL-01'),
});

app.post('/api/admin/products', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product fields.' });
    return;
  }
  try {
    const cleanImages = parsed.data.images.map(sanitizeImageUrl).filter(Boolean);
    const slug = `${slugify(parsed.data.name)}-${crypto.randomBytes(2).toString('hex')}`;

    const created = await db.transaction(async (tx) => {
      const rows = await tx
        .insert(products)
        .values({
          categoryId: parsed.data.categoryId,
          name: parsed.data.name,
          slug,
          sku: parsed.data.sku.toUpperCase(),
          description: parsed.data.description,
          priceInr: parsed.data.priceInr,
          compareAtPriceInr: parsed.data.compareAtPriceInr ?? null,
          images: cleanImages,
          visualKey: parsed.data.visualKey,
          specs: parsed.data.specs,
          isFeatured: parsed.data.isFeatured,
          isBestSeller: parsed.data.isBestSeller,
        })
        .returning();
      const prod = rows[0]!;
      await tx.insert(inventory).values({
        productId: prod.id,
        stockQty: parsed.data.stockQty,
        reservedQty: 0,
        lowStockThreshold: parsed.data.lowStockThreshold,
        warehouseCode: parsed.data.warehouseCode,
      });
      return prod;
    });

    res.status(201).json({ product: created });
  } catch (error) {
    console.error('Failed to create product:', error);
    res.status(500).json({ error: 'Unable to create product. Ensure SKU is unique.' });
  }
});

app.put('/api/admin/products/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = parseIntParam(req.params['id']);
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!id || !parsed.success) {
    res.status(400).json({ error: 'Invalid product update payload.' });
    return;
  }
  try {
    const cleanImages = parsed.data.images.map(sanitizeImageUrl).filter(Boolean);
    const updated = await db.transaction(async (tx) => {
      const rows = await tx
        .update(products)
        .set({
          categoryId: parsed.data.categoryId,
          name: parsed.data.name,
          sku: parsed.data.sku.toUpperCase(),
          description: parsed.data.description,
          priceInr: parsed.data.priceInr,
          compareAtPriceInr: parsed.data.compareAtPriceInr ?? null,
          images: cleanImages,
          visualKey: parsed.data.visualKey,
          specs: parsed.data.specs,
          isFeatured: parsed.data.isFeatured,
          isBestSeller: parsed.data.isBestSeller,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      if (rows.length === 0) return null;

      await tx
        .insert(inventory)
        .values({
          productId: id,
          stockQty: parsed.data.stockQty,
          lowStockThreshold: parsed.data.lowStockThreshold,
          warehouseCode: parsed.data.warehouseCode,
        })
        .onConflictDoUpdate({
          target: inventory.productId,
          set: {
            stockQty: parsed.data.stockQty,
            lowStockThreshold: parsed.data.lowStockThreshold,
            warehouseCode: parsed.data.warehouseCode,
            updatedAt: new Date(),
          },
        });
      return rows[0]!;
    });

    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product: updated });
  } catch (error) {
    console.error('Failed to update product:', error);
    res.status(500).json({ error: 'Could not update product.' });
  }
});

app.delete('/api/admin/products/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = parseIntParam(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  try {
    const deleted = await db.delete(products).where(eq(products.id, id)).returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ deletedId: id });
  } catch (error) {
    console.error('Failed to delete product:', error);
    res.status(500).json({ error: 'Could not delete product.' });
  }
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional().default(''),
  imageUrl: z.string().optional().default(''),
  iconKey: z.string().trim().max(30).optional().default('mountain'),
  displayOrder: z.number().int().min(0).max(999).optional().default(10),
});

app.post('/api/admin/categories', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid category payload.' });
    return;
  }
  try {
    const slug = slugify(parsed.data.name);
    const created = await db
      .insert(categories)
      .values({
        name: parsed.data.name,
        slug,
        description: parsed.data.description,
        imageUrl: sanitizeImageUrl(parsed.data.imageUrl),
        iconKey: parsed.data.iconKey,
        displayOrder: parsed.data.displayOrder,
      })
      .returning();
    res.status(201).json({ category: created[0] });
  } catch (error) {
    console.error('Failed to create category:', error);
    res.status(500).json({ error: 'Unable to create category. Name may already exist.' });
  }
});

app.delete('/api/admin/categories/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = parseIntParam(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid category ID.' });
    return;
  }
  try {
    const linked = await db.select({ total: sql<number>`count(*)::int` }).from(products).where(eq(products.categoryId, id));
    if ((linked[0]?.total ?? 0) > 0) {
      res.status(409).json({ error: 'Move or delete products in this category before removing it.' });
      return;
    }
    await db.delete(categories).where(eq(categories.id, id));
    res.json({ deletedId: id });
  } catch (error) {
    console.error('Failed to delete category:', error);
    res.status(500).json({ error: 'Unable to delete category.' });
  }
});

app.put('/api/admin/inventory/:productId', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const productId = parseIntParam(req.params['productId']);
  const schema = z.object({
    stockQty: z.number().int().min(0).max(100000),
    lowStockThreshold: z.number().int().min(0).max(500),
    warehouseCode: z.string().trim().min(2).max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!productId || !parsed.success) {
    res.status(400).json({ error: 'Invalid inventory update.' });
    return;
  }
  try {
    const updated = await db
      .insert(inventory)
      .values({
        productId,
        stockQty: parsed.data.stockQty,
        lowStockThreshold: parsed.data.lowStockThreshold,
        warehouseCode: parsed.data.warehouseCode,
      })
      .onConflictDoUpdate({
        target: inventory.productId,
        set: {
          stockQty: parsed.data.stockQty,
          lowStockThreshold: parsed.data.lowStockThreshold,
          warehouseCode: parsed.data.warehouseCode,
          updatedAt: new Date(),
        },
      })
      .returning();
    res.json({ inventory: updated[0] });
  } catch (error) {
    console.error('Failed to update inventory:', error);
    res.status(500).json({ error: 'Unable to update stock levels.' });
  }
});

app.get('/api/admin/orders', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        order: orders,
        customerEmail: users.email,
        customerName: users.fullName,
      })
      .from(orders)
      .innerJoin(users, eq(orders.userId, users.id))
      .orderBy(desc(orders.createdAt));

    const hydrated = await hydrateOrders(rows.map((r) => r.order));
    const userMap = new Map(rows.map((r) => [r.order.id, { email: r.customerEmail, name: r.customerName }]));

    res.json({
      orders: hydrated.map((o) => ({
        ...o,
        customerEmail: userMap.get(o.id)?.email ?? '',
        customerName: userMap.get(o.id)?.name ?? '',
      })),
    });
  } catch (error) {
    console.error('Failed to load admin orders:', error);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

app.patch('/api/admin/orders/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = parseIntParam(req.params['id']);
  const schema = z.object({
    status: z.enum(['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
    trackingNumber: z.string().trim().max(80).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!id || !parsed.success) {
    res.status(400).json({ error: 'Invalid order update.' });
    return;
  }
  try {
    const updated = await db
      .update(orders)
      .set({
        status: parsed.data.status,
        trackingNumber: parsed.data.trackingNumber ?? undefined,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id))
      .returning();
    if (updated.length === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const hydrated = await hydrateOrders(updated);
    res.json({ order: hydrated[0] });
  } catch (error) {
    console.error('Failed to update order status:', error);
    res.status(500).json({ error: 'Could not update order status.' });
  }
});

app.get('/api/admin/customers', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        createdAt: users.createdAt,
        orderCount: sql<number>`count(${orders.id})::int`,
        totalSpentInr: sql<number>`COALESCE(SUM(${orders.totalInr}) FILTER (WHERE ${orders.status} <> 'CANCELLED'), 0)::int`,
      })
      .from(users)
      .leftJoin(orders, eq(orders.userId, users.id))
      .groupBy(users.id)
      .orderBy(desc(users.createdAt));
    res.json({ customers: rows });
  } catch (error) {
    console.error('Failed to load customers:', error);
    res.status(500).json({ error: 'Unable to load customers.' });
  }
});

// S3-compatible presign endpoint metadata (ready for AWS S3 credentials)
app.post('/api/admin/uploads/presign', requireAuth, requireAdmin, (req: AuthRequest, res: Response) => {
  const schema = z.object({
    filename: z.string().min(1).max(160),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid upload request.' });
    return;
  }
  const bucket = process.env['AWS_S3_BUCKET'] ?? 'zanskar-gear-media';
  const region = process.env['AWS_REGION'] ?? 'ap-south-1';
  const safeName = parsed.data.filename.replace(/[^a-zA-Z0-9._-]/g, '-');
  const key = `products/${Date.now()}-${safeName}`;
  const cdnDomain = process.env['AWS_CLOUDFRONT_DOMAIN'] ?? `${bucket}.s3.${region}.amazonaws.com`;

  res.json({
    configured: Boolean(process.env['AWS_ACCESS_KEY_ID'] && process.env['AWS_SECRET_ACCESS_KEY']),
    bucket,
    region,
    key,
    publicUrl: `https://${cdnDomain}/${key}`,
    note: 'Configure AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET, and AWS_REGION to sign live PUT URLs (full AWS SDK v2 S3 service is included in /backend/java-spring).',
  });
});

// Explicit fallback static mounts for local and production image assets
app.use('/images', express.static(path.resolve(process.cwd(), 'public/images')));
app.use('/src/assets/images', express.static(path.resolve(process.cwd(), 'src/assets/images')));

// Catch unknown API routes cleanly
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zanskar Gear server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
