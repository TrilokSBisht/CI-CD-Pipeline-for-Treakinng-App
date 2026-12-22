package com.zanskargear.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;

/**
 * Public catalogue endpoints backing Docker Compose deployments where Nginx proxies
 * /api/* to the Java Spring Boot backend on port 8080.
 */
@RestController
@RequestMapping("/api")
public class CatalogController {

    private static final Map<String, CouponRule> COUPONS = Map.of(
        "TRAIL15", new CouponRule(15, 2500, 3000, "15% off up to ₹2,500"),
        "SUMMIT10", new CouponRule(10, 1800, 1500, "10% off up to ₹1,800"),
        "HIMALAYA500", new CouponRule(0, 500, 5000, "Flat ₹500 off above ₹5,000")
    );

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public CatalogController(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/categories")
    public Map<String, Object> listCategories() {
        List<Map<String, Object>> categories = jdbc.query(
            """
            SELECT c.id, c.name, c.slug, c.description, c.image_url, c.icon_key, c.display_order,
                   COUNT(p.id)::int AS product_count
            FROM categories c
            LEFT JOIN products p ON p.category_id = c.id
            GROUP BY c.id
            ORDER BY c.display_order ASC, c.name ASC
            """,
            (rs, rowNum) -> {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("id", rs.getInt("id"));
                row.put("name", rs.getString("name"));
                row.put("slug", rs.getString("slug"));
                row.put("description", rs.getString("description"));
                row.put("imageUrl", rs.getString("image_url"));
                row.put("iconKey", rs.getString("icon_key"));
                row.put("displayOrder", rs.getInt("display_order"));
                row.put("productCount", rs.getInt("product_count"));
                return row;
            }
        );
        return Map.of("categories", categories);
    }

    @GetMapping("/products")
    public Map<String, Object> listProducts(
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String category,
        @RequestParam(required = false) Integer maxPrice,
        @RequestParam(defaultValue = "featured") String sort
    ) {
        StringBuilder sql = new StringBuilder("""
            SELECT p.id, p.category_id, c.name AS category_name, c.slug AS category_slug,
                   p.name, p.slug, p.sku, p.description, p.price_inr, p.compare_at_price_inr,
                   p.specs::text AS specs_json, p.images::text AS images_json, p.visual_key,
                   p.is_featured, p.is_best_seller, p.rating_avg, p.review_count,
                   COALESCE(i.stock_qty, 0) AS stock_qty,
                   COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
                   COALESCE(i.warehouse_code, 'IN-DEL-01') AS warehouse_code
            FROM products p
            JOIN categories c ON c.id = p.category_id
            LEFT JOIN inventory i ON i.product_id = p.id
            WHERE 1=1
            """);

        List<Object> params = new ArrayList<>();
        if (q != null && !q.isBlank()) {
            sql.append(" AND (LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(p.sku) LIKE ?)");
            String pattern = "%" + q.trim().toLowerCase() + "%";
            params.add(pattern);
            params.add(pattern);
            params.add(pattern);
        }
        if (category != null && !category.isBlank() && !"all".equalsIgnoreCase(category)) {
            sql.append(" AND c.slug = ?");
            params.add(category.trim());
        }
        if (maxPrice != null && maxPrice > 0) {
            sql.append(" AND p.price_inr <= ?");
            params.add(maxPrice);
        }

        String orderBy = switch (sort) {
            case "price_asc" -> "p.price_inr ASC, p.id ASC";
            case "price_desc" -> "p.price_inr DESC, p.id ASC";
            case "rating" -> "p.rating_avg DESC, p.review_count DESC, p.id ASC";
            case "newest" -> "p.created_at DESC, p.id DESC";
            default -> "p.is_featured DESC, p.is_best_seller DESC, p.id ASC";
        };
        sql.append(" ORDER BY ").append(orderBy);

        List<Map<String, Object>> products = jdbc.query(sql.toString(), this::mapProduct, params.toArray());
        return Map.of("products", products);
    }

    @GetMapping("/products/{slug}")
    public ResponseEntity<Map<String, Object>> getProductBySlug(@PathVariable String slug) {
        List<Map<String, Object>> rows = jdbc.query("""
            SELECT p.id, p.category_id, c.name AS category_name, c.slug AS category_slug,
                   p.name, p.slug, p.sku, p.description, p.price_inr, p.compare_at_price_inr,
                   p.specs::text AS specs_json, p.images::text AS images_json, p.visual_key,
                   p.is_featured, p.is_best_seller, p.rating_avg, p.review_count,
                   COALESCE(i.stock_qty, 0) AS stock_qty,
                   COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold,
                   COALESCE(i.warehouse_code, 'IN-DEL-01') AS warehouse_code
            FROM products p
            JOIN categories c ON c.id = p.category_id
            LEFT JOIN inventory i ON i.product_id = p.id
            WHERE p.slug = ?
            LIMIT 1
            """, this::mapProduct, slug);

        if (rows.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("error", "Product not found."));
        }
        Map<String, Object> product = rows.get(0);
        int productId = (int) product.get("id");
        List<Map<String, Object>> reviews = jdbc.query("""
            SELECT r.id, r.product_id, p.name AS product_name, p.slug AS product_slug,
                   r.reviewer_name, r.rating, r.title, r.comment, r.trek_route,
                   r.verified_purchase, r.created_at
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            WHERE r.product_id = ?
            ORDER BY r.created_at DESC
            """, this::mapReview, productId);

        return ResponseEntity.ok(Map.of("product", product, "reviews", reviews));
    }

    @GetMapping("/reviews/featured")
    public Map<String, Object> listFeaturedReviews() {
        List<Map<String, Object>> reviews = jdbc.query("""
            SELECT r.id, r.product_id, p.name AS product_name, p.slug AS product_slug,
                   r.reviewer_name, r.rating, r.title, r.comment, r.trek_route,
                   r.verified_purchase, r.created_at
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            ORDER BY r.verified_purchase DESC, r.rating DESC, r.created_at DESC
            LIMIT 6
            """, this::mapReview);
        return Map.of("reviews", reviews);
    }

    @PostMapping("/coupons/validate")
    public ResponseEntity<Map<String, Object>> validateCoupon(@RequestBody Map<String, Object> body) {
        String code = String.valueOf(body.getOrDefault("code", "")).trim().toUpperCase();
        int subtotalInr = 0;
        Object rawSubtotal = body.get("subtotalInr");
        if (rawSubtotal instanceof Number n) {
            subtotalInr = Math.max(0, n.intValue());
        }
        CouponRule rule = COUPONS.get(code);
        if (rule == null) {
            return ResponseEntity.status(404).body(Map.of("error", "Invalid coupon code."));
        }
        if (subtotalInr < rule.minSubtotalInr()) {
            return ResponseEntity.badRequest().body(
                Map.of("error", "Minimum order of ₹" + rule.minSubtotalInr() + " required for " + code + ".")
            );
        }
        int discountInr = rule.percent() > 0
            ? Math.min((int) Math.round((subtotalInr * rule.percent()) / 100.0), rule.maxDiscountInr())
            : rule.maxDiscountInr();
        return ResponseEntity.ok(Map.of(
            "code", code,
            "discountInr", discountInr,
            "label", rule.label()
        ));
    }

    private Map<String, Object> mapProduct(ResultSet rs, int rowNum) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", rs.getInt("id"));
        row.put("categoryId", rs.getInt("category_id"));
        row.put("categoryName", rs.getString("category_name"));
        row.put("categorySlug", rs.getString("category_slug"));
        row.put("name", rs.getString("name"));
        row.put("slug", rs.getString("slug"));
        row.put("sku", rs.getString("sku"));
        row.put("description", rs.getString("description"));
        row.put("priceInr", rs.getInt("price_inr"));
        int compareAt = rs.getInt("compare_at_price_inr");
        row.put("compareAtPriceInr", rs.wasNull() ? null : compareAt);
        row.put("specs", parseJsonMap(rs.getString("specs_json")));
        row.put("images", parseJsonList(rs.getString("images_json")));
        row.put("visualKey", rs.getString("visual_key"));
        row.put("isFeatured", rs.getBoolean("is_featured"));
        row.put("isBestSeller", rs.getBoolean("is_best_seller"));
        row.put("ratingAvg", rs.getString("rating_avg"));
        row.put("reviewCount", rs.getInt("review_count"));
        row.put("stockQty", rs.getInt("stock_qty"));
        row.put("lowStockThreshold", rs.getInt("low_stock_threshold"));
        row.put("warehouseCode", rs.getString("warehouse_code"));
        return row;
    }

    private Map<String, Object> mapReview(ResultSet rs, int rowNum) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", rs.getInt("id"));
        row.put("productId", rs.getInt("product_id"));
        row.put("productName", rs.getString("product_name"));
        row.put("productSlug", rs.getString("product_slug"));
        row.put("reviewerName", rs.getString("reviewer_name"));
        row.put("rating", rs.getInt("rating"));
        row.put("title", rs.getString("title"));
        row.put("comment", rs.getString("comment"));
        row.put("trekRoute", rs.getString("trek_route"));
        row.put("verifiedPurchase", rs.getBoolean("verified_purchase"));
        row.put("createdAt", rs.getTimestamp("created_at").toInstant().toString());
        return row;
    }

    private Map<String, String> parseJsonMap(String json) {
        if (json == null || json.isBlank()) return Collections.emptyMap();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Collections.emptyMap();
        }
    }

    private List<String> parseJsonList(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private record CouponRule(int percent, int maxDiscountInr, int minSubtotalInr, String label) {}
}
