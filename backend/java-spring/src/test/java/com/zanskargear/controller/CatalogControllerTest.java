```java
package com.zanskargear.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class CatalogControllerTest {

    @Mock
    private JdbcTemplate jdbcTemplate;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        CatalogController controller = new CatalogController(jdbcTemplate, new ObjectMapper());
        mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
    }

    @Test
    @DisplayName("GET /api/categories maps rows and returns categories list")
    @SuppressWarnings("unchecked")
    void listCategoriesReturnsMappedCategories() throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getInt("id")).thenReturn(1);
        when(rs.getString("name")).thenReturn("Trekking Backpacks");
        when(rs.getString("slug")).thenReturn("trekking-backpacks");
        when(rs.getString("description")).thenReturn("Internal-frame expedition rucksacks.");
        when(rs.getString("image_url")).thenReturn("/images/trekking-backpack.jpg");
        when(rs.getString("icon_key")).thenReturn("backpack");
        when(rs.getInt("display_order")).thenReturn(1);
        when(rs.getInt("product_count")).thenReturn(2);

        when(jdbcTemplate.query(anyString(), any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<Map<String, Object>> mapper = inv.getArgument(1);
            return List.of(mapper.mapRow(rs, 0));
        });

        mockMvc.perform(get("/api/categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories[0].slug").value("trekking-backpacks"))
                .andExpect(jsonPath("$.categories[0].imageUrl").value("/images/trekking-backpack.jpg"))
                .andExpect(jsonPath("$.categories[0].productCount").value(2));
    }

    @Test
    @DisplayName("GET /api/products applies search, category, maxPrice, and sort filters")
    @SuppressWarnings("unchecked")
    void listProductsAppliesFiltersAndSorting() throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getInt("id")).thenReturn(10);
        when(rs.getInt("category_id")).thenReturn(1);
        when(rs.getString("category_name")).thenReturn("Trekking Backpacks");
        when(rs.getString("category_slug")).thenReturn("trekking-backpacks");
        when(rs.getString("name")).thenReturn("Nun Kun 65L Expedition Pack");
        when(rs.getString("slug")).thenReturn("nun-kun-65l-expedition-pack");
        when(rs.getString("sku")).thenReturn("ZG-PK-065");
        when(rs.getString("description")).thenReturn("Expedition rucksack");
        when(rs.getInt("price_inr")).thenReturn(8490);
        when(rs.getInt("compare_at_price_inr")).thenReturn(9990);
        when(rs.wasNull()).thenReturn(false);
        when(rs.getString("specs_json")).thenReturn("{\"Capacity\":\"65L\"}");
        when(rs.getString("images_json")).thenReturn("[\"/images/trekking-backpack.jpg\"]");
        when(rs.getString("visual_key")).thenReturn("backpack");
        when(rs.getBoolean("is_featured")).thenReturn(true);
        when(rs.getBoolean("is_best_seller")).thenReturn(true);
        when(rs.getString("rating_avg")).thenReturn("5.00");
        when(rs.getInt("review_count")).thenReturn(1);
        when(rs.getInt("stock_qty")).thenReturn(28);
        when(rs.getInt("low_stock_threshold")).thenReturn(6);
        when(rs.getString("warehouse_code")).thenReturn("IN-DEL-01");

        when(jdbcTemplate.query(
                anyString(),
                any(RowMapper.class),
                any(Object[].class)
        )).thenAnswer(inv -> {
            RowMapper<Map<String, Object>> mapper = inv.getArgument(1);
            return List.of(mapper.mapRow(rs, 0));
        });

        mockMvc.perform(get("/api/products")
                        .param("q", "Nun Kun")
                        .param("category", "trekking-backpacks")
                        .param("maxPrice", "10000")
                        .param("sort", "price_asc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].slug").value("nun-kun-65l-expedition-pack"))
                .andExpect(jsonPath("$.products[0].priceInr").value(8490))
                .andExpect(jsonPath("$.products[0].specs.Capacity").value("65L"))
                .andExpect(jsonPath("$.products[0].images[0]").value("/images/trekking-backpack.jpg"));

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);

        verify(jdbcTemplate).query(
                sqlCaptor.capture(),
                any(RowMapper.class),
                any(Object[].class)
        );

        assertTrue(sqlCaptor.getValue().contains("ORDER BY p.price_inr ASC"));
        assertTrue(sqlCaptor.getValue().contains("c.slug = ?"));
        assertTrue(sqlCaptor.getValue().contains("p.price_inr <= ?"));
    }

    @Test
    @DisplayName("GET /api/products/{slug} returns 404 when slug does not exist")
    @SuppressWarnings("unchecked")
    void getProductBySlugReturns404WhenMissing() throws Exception {
        when(jdbcTemplate.query(anyString(), any(RowMapper.class), any(Object[].class)))
                .thenReturn(List.of());

        mockMvc.perform(get("/api/products/non-existent-gear"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Product not found."));
    }

    @Test
    @DisplayName("GET /api/products/{slug} returns 200 with product details and reviews")
    @SuppressWarnings("unchecked")
    void getProductBySlugReturnsProductAndReviews() throws Exception {
        Map<String, Object> product = Map.of(
                "id", 10,
                "slug", "nun-kun-65l-expedition-pack",
                "name", "Nun Kun 65L Expedition Pack",
                "priceInr", 8490);

        Map<String, Object> review = Map.of(
                "id", 5,
                "reviewerName", "Rohan Deshmukh",
                "rating", 5);

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), any(Object[].class)))
                .thenReturn(List.of(product))
                .thenReturn(List.of(review));

        mockMvc.perform(get("/api/products/nun-kun-65l-expedition-pack"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product.slug").value("nun-kun-65l-expedition-pack"))
                .andExpect(jsonPath("$.reviews[0].reviewerName").value("Rohan Deshmukh"));
    }

    @Test
    @DisplayName("GET /api/reviews/featured maps review records")
    @SuppressWarnings("unchecked")
    void listFeaturedReviewsReturnsMappedReviews() throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getInt("id")).thenReturn(5);
        when(rs.getInt("product_id")).thenReturn(10);
        when(rs.getString("product_name")).thenReturn("Nun Kun 65L Expedition Pack");
        when(rs.getString("product_slug")).thenReturn("nun-kun-65l-expedition-pack");
        when(rs.getString("reviewer_name")).thenReturn("Rohan Deshmukh");
        when(rs.getInt("rating")).thenReturn(5);
        when(rs.getString("title")).thenReturn("Carried 19 kg smoothly");
        when(rs.getString("comment")).thenReturn("Zero shoulder hotspot.");
        when(rs.getString("trek_route")).thenReturn("Pin Bhaba Pass, 4,915m");
        when(rs.getBoolean("verified_purchase")).thenReturn(true);
        when(rs.getTimestamp("created_at"))
                .thenReturn(Timestamp.from(Instant.parse("2026-12-01T00:00:00Z")));

        when(jdbcTemplate.query(anyString(), any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<Map<String, Object>> mapper = inv.getArgument(1);
            return List.of(mapper.mapRow(rs, 0));
        });

        mockMvc.perform(get("/api/reviews/featured"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviews[0].reviewerName").value("Rohan Deshmukh"))
                .andExpect(jsonPath("$.reviews[0].verifiedPurchase").value(true));
    }

    @Test
    @DisplayName("POST /api/coupons/validate computes TRAIL15 percentage discount capped at ₹2,500")
    void validateCouponAppliesPercentageAndCap() throws Exception {
        mockMvc.perform(post("/api/coupons/validate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"trail15\",\"subtotalInr\":20000}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("TRAIL15"))
                .andExpect(jsonPath("$.discountInr").value(2500));
    }

    @Test
    @DisplayName("POST /api/coupons/validate computes flat HIMALAYA500 discount")
    void validateCouponAppliesFlatDiscount() throws Exception {
        mockMvc.perform(post("/api/coupons/validate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"HIMALAYA500\",\"subtotalInr\":6000}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.discountInr").value(500));
    }

    @Test
    @DisplayName("POST /api/coupons/validate rejects unknown code with 404 and low subtotal with 400")
    void validateCouponRejectsInvalidAndLowSubtotal() throws Exception {
        mockMvc.perform(post("/api/coupons/validate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"FAKE99\",\"subtotalInr\":5000}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Invalid coupon code."));

        mockMvc.perform(post("/api/coupons/validate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"TRAIL15\",\"subtotalInr\":1000}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Minimum order of ₹3000 required for TRAIL15."));
    }
}
```git add