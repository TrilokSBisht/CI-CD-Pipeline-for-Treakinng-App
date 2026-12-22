import { count, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { categories, inventory, products, reviews } from './schema.ts';
import { SEED_CATEGORIES, SEED_PRODUCTS, SEED_REVIEWS } from './seed-data.ts';

let seedPromise: Promise<void> | null = null;
let seedCompleted = false;

async function runSeed(): Promise<void> {
  const existingCats = await db.select({ total: count() }).from(categories);
  const hasCategories = (existingCats[0]?.total ?? 0) > 0;

  if (hasCategories) {
    seedCompleted = true;
    return;
  }

  for (const cat of SEED_CATEGORIES) {
    await db
      .insert(categories)
      .values({
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        imageUrl: cat.imageUrl,
        iconKey: cat.iconKey,
        displayOrder: cat.displayOrder,
      })
      .onConflictDoNothing({ target: categories.slug });
  }

  const allCats = await db.select().from(categories);
  const catMap = new Map<string, number>();
  for (const c of allCats) {
    catMap.set(c.slug, c.id);
  }

  for (const p of SEED_PRODUCTS) {
    const categoryId = catMap.get(p.categorySlug);
    if (!categoryId) continue;

    await db
      .insert(products)
      .values({
        categoryId,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        description: p.description,
        priceInr: p.priceInr,
        compareAtPriceInr: p.compareAtPriceInr,
        specs: p.specs,
        images: p.images,
        visualKey: p.visualKey,
        isFeatured: p.isFeatured,
        isBestSeller: p.isBestSeller,
      })
      .onConflictDoNothing({ target: products.slug });
  }

  const allProducts = await db.select().from(products);
  const productMap = new Map<string, number>();
  for (const p of allProducts) {
    productMap.set(p.slug, p.id);
  }

  for (const p of SEED_PRODUCTS) {
    const productId = productMap.get(p.slug);
    if (!productId) continue;
    await db
      .insert(inventory)
      .values({
        productId,
        stockQty: p.stockQty,
        reservedQty: 0,
        lowStockThreshold: p.lowStockThreshold,
        warehouseCode: p.warehouseCode,
      })
      .onConflictDoNothing({ target: inventory.productId });
  }

  const existingReviews = await db.select({ total: count() }).from(reviews);
  if ((existingReviews[0]?.total ?? 0) === 0) {
    for (const r of SEED_REVIEWS) {
      const productId = productMap.get(r.productSlug);
      if (!productId) continue;
      await db.insert(reviews).values({
        productId,
        userId: null,
        reviewerName: r.reviewerName,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        trekRoute: r.trekRoute,
        verifiedPurchase: r.verifiedPurchase,
      });
    }
  }

  // Recompute product rating aggregates
  for (const p of allProducts) {
    const stats = await db
      .select({
        avg: sql<string>`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0.00)::text`,
        total: sql<number>`count(*)::int`,
      })
      .from(reviews)
      .where(eq(reviews.productId, p.id));

    await db
      .update(products)
      .set({
        ratingAvg: stats[0]?.avg ?? '0.00',
        reviewCount: stats[0]?.total ?? 0,
      })
      .where(eq(products.id, p.id));
  }

  seedCompleted = true;
}

export async function ensureSeeded(): Promise<void> {
  if (seedCompleted) return;
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}
