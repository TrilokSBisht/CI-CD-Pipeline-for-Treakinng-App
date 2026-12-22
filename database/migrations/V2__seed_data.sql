-- Flyway / PostgreSQL V2 Migration: Idempotent sample catalog seed data for Zanskar Gear

INSERT INTO categories (name, slug, description, image_url, icon_key, display_order) VALUES
  ('Trekking Backpacks', 'trekking-backpacks', 'Internal-frame expedition rucksacks built for multi-day Himalayan load carrying.', '/images/trekking-backpack.jpg', 'backpack', 1),
  ('Trekking Shoes', 'trekking-shoes', 'Waterproof high-ankle leather and suede boots with high-grip mountain lugs.', '/images/trekking-boots.jpg', 'footprints', 2),
  ('Camping Tents', 'camping-tents', 'Geodesic 3- and 4-season alpine shelters tested against ridge winds and snow load.', '/images/camping-tent.jpg', 'tent', 3),
  ('Sleeping Bags', 'sleeping-bags', 'Hydrophobic down and hollow-fibre mummy bags rated down to -20°C.', '/images/sleeping-bag.jpg', 'moon', 4),
  ('Trekking Jackets', 'trekking-jackets', '3-layer waterproof hardshells and packable insulated mid-layers.', '/images/hardshell-jacket.jpg', 'wind', 5),
  ('Hiking Poles', 'hiking-poles', 'Ultralight 7075 aluminum and carbon-fibre telescopic trekking poles.', '', 'poles', 6),
  ('Thermal Wear', 'thermal-wear', 'Merino wool base layers and high-wicking fleece engineered for sub-zero mornings.', '', 'thermal', 7),
  ('Headlamps & Accessories', 'headlamps-accessories', 'Rechargeable cold-weather headlamps, dry bags, gaiters, and alpine cookware.', '', 'headlamp', 8)
ON CONFLICT (slug) DO NOTHING;

-- Products (14 realistic Indian trekking items in INR)
INSERT INTO products (category_id, name, slug, sku, description, price_inr, compare_at_price_inr, specs, images, visual_key, is_featured, is_best_seller, rating_avg, review_count)
VALUES
  (
    (SELECT id FROM categories WHERE slug = 'trekking-backpacks'),
    'Nun Kun 65L Expedition Pack', 'nun-kun-65l-expedition-pack', 'ZG-PK-065',
    'Dual-stay aluminum frame rucksack crafted from 420D ripstop Cordura with a detachable summit lid, bottom sleeping-bag compartment, ice-axe loops, and integrated monsoon rain cover. Tuned for 18–22 kg loads on 7–10 day crossings.',
    8490, 9990,
    '{"Capacity":"65 Litres (+10L Collar)","Weight":"2.18 kg","Fabric":"420D Ripstop Nylon, PU 3000mm","Frame":"Twin 7075 Aluminum Stays","Torso":"Adjustable 42–54 cm","Origin":"Assembled in Manali, HP"}'::jsonb,
    '["/images/trekking-backpack.jpg"]'::jsonb, 'backpack', TRUE, TRUE, 5.00, 1
  ),
  (
    (SELECT id FROM categories WHERE slug = 'trekking-backpacks'),
    'Hampta 45L Fastpack', 'hampta-45l-fastpack', 'ZG-PK-045',
    'Nimble alpine pack with ventilated mesh back panel, hydration sleeve, and hip-belt utility pockets. Ideal for 4–6 day teahouse and camp treks across Himachal and Uttarakhand.',
    5790, 6800,
    '{"Capacity":"45 Litres","Weight":"1.46 kg","Fabric":"210D High-Tenacity Ripstop","Raincover":"Included (High-Vis Slate)","Hydration":"3L Bladder Compatible"}'::jsonb,
    '["/images/trekking-backpack.jpg"]'::jsonb, 'backpack', FALSE, FALSE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'trekking-shoes'),
    'Spiti Mid GTX High-Ankle Boot', 'spiti-mid-gtx-boot', 'ZG-FT-201',
    'Full-grain suede upper wrapped in a 360-degree rubber scree rand with a breathable waterproof membrane and aggressive 5mm lugs for moraine, wet granite, and packed snow.',
    7990, 9490,
    '{"Upper":"2.0mm Hydrophobic Suede + Cordura","Membrane":"4-Layer Waterproof Breathable","Outsole":"Dual-Density High-Grip Rubber (5mm Lug)","Weight":"610 g per boot (UK 9)","Ankle":"Reinforced High Collar","Sizing":"UK 6 – UK 11"}'::jsonb,
    '["/images/trekking-boots.jpg"]'::jsonb, 'boots', TRUE, TRUE, 5.00, 1
  ),
  (
    (SELECT id FROM categories WHERE slug = 'trekking-shoes'),
    'Roopkund Ridge Alpine Boot', 'roopkund-ridge-alpine-boot', 'ZG-FT-305',
    'Semi-rigid shank trekking boot engineered for high passes and strap-on crampon compatibility. Gusseted tongue blocks scree and slush through river crossings.',
    10990, NULL,
    '{"Shank":"TPU Semi-Rigid 3/4","Insulation":"200g Thermal Footbed Lining","Crampon":"C1 / Strap-On Compatible","Weight":"695 g per boot (UK 9)"}'::jsonb,
    '["/images/trekking-boots.jpg"]'::jsonb, 'boots', FALSE, FALSE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'camping-tents'),
    'Kang Yatse 2P 4-Season Tent', 'kang-yatse-2p-4-season-tent', 'ZG-TN-204',
    'True geodesic 4-pole structure built to shrug off 75 km/h katabatic ridge gusts and heavy overnight snow. Dual vestibules provide sheltered stove and boot storage above 4,800m.',
    16490, 19500,
    '{"Capacity":"2 Person (Expedition)","Rainfly":"40D Sil-Nylon, 5000mm HH","Floor":"70D Ripstop Taffeta, 8000mm HH","Poles":"4 × 9.5mm 7001-T6 Alloy","PackedWeight":"3.25 kg","Season":"4-Season High Altitude"}'::jsonb,
    '["/images/camping-tent.jpg"]'::jsonb, 'tent', TRUE, TRUE, 5.00, 1
  ),
  (
    (SELECT id FROM categories WHERE slug = 'camping-tents'),
    'Deori 3P All-Weather Dome', 'deori-3p-dome-tent', 'ZG-TN-302',
    'Spacious 3-person camp shelter with colour-coded rapid pitch poles, taped seams, and breathable mesh inner canopy for Sahyadri monsoons and Himalayan meadows.',
    11290, 12990,
    '{"Capacity":"3 Person","Rainfly":"3000mm Hydrostatic Head","PackedWeight":"2.9 kg","Doors":"2 Opposite Vestibule Doors"}'::jsonb,
    '["/images/camping-tent.jpg"]'::jsonb, 'tent', FALSE, FALSE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'sleeping-bags'),
    'Chadar -15°C Down Mummy Bag', 'chadar-minus-15-down-bag', 'ZG-SB-115',
    'Box-baffle construction stuffed with 800-fill hydrophobic duck down to eliminate cold spots during mid-winter Zanskar, Kedarkantha, and base-camp expeditions.',
    13990, 16500,
    '{"ComfortRating":"-10°C (Limit -15°C)","Fill":"850g 800FP Hydrophobic Down","Shell":"20D Pertex-Grade Ripstop Nylon","Weight":"1.42 kg","PackedSize":"21 × 36 cm (Compressed)"}'::jsonb,
    '["/images/sleeping-bag.jpg"]'::jsonb, 'sleeping-bag', TRUE, TRUE, 5.00, 1
  ),
  (
    (SELECT id FROM categories WHERE slug = 'sleeping-bags'),
    'Kedarkantha -5°C Synthetic Bag', 'kedarkantha-minus-5-bag', 'ZG-SB-005',
    'Moisture-resilient dual-layer hollow-fibre fill retains loft in damp monsoon camps and crisp autumn meadows. Includes anatomical footbox and anti-snag draft tube.',
    4990, 5990,
    '{"ComfortRating":"0°C (Limit -5°C)","Fill":"Hollow-Fibre Spiral 320 gsm","Weight":"1.58 kg","Length":"215 cm (Fits up to 6''2\")"}'::jsonb,
    '["/images/sleeping-bag.jpg"]'::jsonb, 'sleeping-bag', FALSE, FALSE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'trekking-jackets'),
    'Stok 3L Waterproof Hardshell', 'stok-3l-waterproof-hardshell', 'ZG-JK-301',
    'Seam-sealed 3-layer storm shell with helmet-compatible wired hood, dual Aquaguard chest pockets accessible with a pack harness, and two-way pit zips for steep ascents.',
    9490, 11200,
    '{"Waterproof":"20,000 mm Hydrostatic Head","Breathability":"20,000 g/m²/24h MVTR","Zippers":"YKK AquaGuard Matte Sealed","Weight":"435 g (Size M)","Seams":"13mm Micro-Taped Throughout"}'::jsonb,
    '["/images/hardshell-jacket.jpg"]'::jsonb, 'jacket', TRUE, TRUE, 4.00, 1
  ),
  (
    (SELECT id FROM categories WHERE slug = 'trekking-jackets'),
    'Pin Parvati Insulated Down Hoody', 'pin-parvati-down-hoody', 'ZG-JK-410',
    'Ultralight 700-fill belay and camp jacket that stuffs cleanly into its left handwarmer pocket. High collar blocks spindrift during ridge halts.',
    6890, 7990,
    '{"Fill":"700FP Responsibly Sourced Down","Weight":"380 g (Size M)","DWR":"PFC-Free Durable Water Repellent"}'::jsonb,
    '["/images/hardshell-jacket.jpg"]'::jsonb, 'jacket', FALSE, FALSE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'hiking-poles'),
    'Pangarchulla Carbon Lock Poles (Pair)', 'pangarchulla-carbon-poles', 'ZG-PL-102',
    'Three-section matte carbon-fibre trekking poles with gloved-hand lever locks, sweat-wicking cork grips, tungsten carbide tips, and interchangeable snow and mud baskets.',
    3290, 3990,
    '{"Material":"T700 Matte Carbon Fibre","Locking":"External Aluminum Flick-Lock","Length":"62 cm packed / 135 cm extended","Weight":"215 g per pole","Includes":"2 Poles + Snow & Mud Baskets"}'::jsonb,
    '[]'::jsonb, 'poles', TRUE, FALSE, 5.00, 1
  ),
  (
    (SELECT id FROM categories WHERE slug = 'thermal-wear'),
    'Ladakh 230 Merino Base Layer Set', 'ladakh-230-merino-set', 'ZG-TH-230',
    'Top-and-bottom 230 gsm superfine merino wool thermal set with flatlock anti-chafe seams and natural odour resistance for multi-day sub-zero expeditions.',
    4290, 4990,
    '{"Fabric":"100% 18.5-Micron Merino Wool","Weight":"230 gsm Midweight","Fit":"Next-to-Skin Athletic","Care":"Cold Gentle Wash / Line Dry"}'::jsonb,
    '[]'::jsonb, 'thermal', FALSE, TRUE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'headlamps-accessories'),
    'Summit 550R Cold-Weather Headlamp', 'summit-550r-headlamp', 'ZG-AC-550',
    'IPX6 waterproof USB-C rechargeable headlamp delivering 550 lumens with red-light night preservation, wide camp flood, and lock mode for summit pushes.',
    2190, 2690,
    '{"Output":"550 Lumens Max (110m Beam)","Battery":"1800mAh Li-Po (USB-C)","Runtime":"6 hrs High / 95 hrs Eco","Rating":"IPX6 Storm Waterproof","Weight":"86 g"}'::jsonb,
    '[]'::jsonb, 'headlamp', FALSE, TRUE, 0.00, 0
  ),
  (
    (SELECT id FROM categories WHERE slug = 'headlamps-accessories'),
    'Bhrigu 25L Roll-Top Dry Bag', 'bhrigu-25l-dry-bag', 'ZG-AC-025',
    'Welded TPU roll-top liner keeps sleeping bags and electronics completely dry across knee-deep river crossings and continuous Western Ghats downpours.',
    1290, NULL,
    '{"Capacity":"25 Litres","Material":"70D TPU Laminated Ripstop","Rating":"IPX7 Submersible Closure","Weight":"132 g"}'::jsonb,
    '[]'::jsonb, 'drybag', FALSE, FALSE, 0.00, 0
  )
ON CONFLICT (slug) DO NOTHING;

-- Inventory rows for each seeded product
INSERT INTO inventory (product_id, stock_qty, low_stock_threshold, warehouse_code)
SELECT p.id, v.stock_qty, v.low_stock, v.warehouse
FROM (VALUES
  ('nun-kun-65l-expedition-pack', 28, 6, 'IN-DEL-01'),
  ('hampta-45l-fastpack', 34, 8, 'IN-DEL-01'),
  ('spiti-mid-gtx-boot', 22, 5, 'IN-BLR-02'),
  ('roopkund-ridge-alpine-boot', 9, 4, 'IN-DEL-01'),
  ('kang-yatse-2p-4-season-tent', 14, 4, 'IN-DEL-01'),
  ('deori-3p-dome-tent', 19, 5, 'IN-BLR-02'),
  ('chadar-minus-15-down-bag', 16, 4, 'IN-DEL-01'),
  ('kedarkantha-minus-5-bag', 41, 8, 'IN-DEL-01'),
  ('stok-3l-waterproof-hardshell', 26, 6, 'IN-DEL-01'),
  ('pin-parvati-down-hoody', 31, 6, 'IN-BLR-02'),
  ('pangarchulla-carbon-poles', 48, 10, 'IN-DEL-01'),
  ('ladakh-230-merino-set', 55, 12, 'IN-DEL-01'),
  ('summit-550r-headlamp', 64, 15, 'IN-BLR-02'),
  ('bhrigu-25l-dry-bag', 72, 15, 'IN-DEL-01')
) AS v(slug, stock_qty, low_stock, warehouse)
JOIN products p ON p.slug = v.slug
ON CONFLICT (product_id) DO NOTHING;

-- Seed featured reviews only if reviews table is empty
INSERT INTO reviews (product_id, reviewer_name, rating, title, comment, trek_route, verified_purchase)
SELECT p.id, r.reviewer_name, r.rating, r.title, r.comment, r.trek_route, r.verified
FROM (VALUES
  ('nun-kun-65l-expedition-pack', 'Rohan Deshmukh', 5, 'Carried 19 kg smoothly across Pin Bhaba', 'Zero shoulder hotspot even on the boulder scree descent toward Mud village. The twin aluminum stays actually transfer load to the hip belt properly, and the monsoon cover kept everything dry through a 4-hour hailstorm.', 'Pin Bhaba Pass, 4,915m', TRUE),
  ('spiti-mid-gtx-boot', 'Ananya Nair', 5, 'Rock-solid grip on wet moraine', 'Wore them straight from Manali on Hampta Pass with almost zero break-in. Crossed three glacial streams ankle-deep and my wool socks stayed bone dry.', 'Hampta Pass, 4,270m', TRUE),
  ('kang-yatse-2p-4-season-tent', 'Vikramaditya Joshi', 5, 'Held firm through 60 km/h gusts at base camp', 'Set up easily in fading light at 4,900m even with liner gloves on. Minimal condensation compared to other double-wall tents I have pitched in Ladakh.', 'Kang Yatse II Base Camp', TRUE),
  ('chadar-minus-15-down-bag', 'Meera Kulkarni', 5, 'Warm down to -18°C inside the cave camp', 'Paired this with a closed-cell mat on the Zanskar gorge trek and slept through the night without shivering once. Packs remarkably small inside a 65L sack.', 'Chadar Frozen River Trek', TRUE),
  ('stok-3l-waterproof-hardshell', 'Arjun Malhotra', 4, 'Pit zips make a huge difference on steep climbs', 'Blocked freezing wind above 4,500m and shed constant drizzle in Sikkim. Chest pockets sit nicely above the backpack sternum strap.', 'Goechala Trek, Sikkim', TRUE),
  ('pangarchulla-carbon-poles', 'Siddharth Rao', 5, 'Saved my knees on the Kuari descent', 'Lever locks never slipped even when leaning hard downhill with a heavy pack. Cork grips handle sweaty palms far better than foam.', 'Kuari Pass & Pangarchulla', TRUE)
) AS r(slug, reviewer_name, rating, title, comment, trek_route, verified)
JOIN products p ON p.slug = r.slug
WHERE NOT EXISTS (SELECT 1 FROM reviews LIMIT 1);
