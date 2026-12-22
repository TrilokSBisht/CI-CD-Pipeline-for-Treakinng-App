export interface SeedCategory {
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  iconKey: string;
  displayOrder: number;
}

export interface SeedProduct {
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
  stockQty: number;
  lowStockThreshold: number;
  warehouseCode: string;
}

export interface SeedReview {
  productSlug: string;
  reviewerName: string;
  rating: number;
  title: string;
  comment: string;
  trekRoute: string;
  verifiedPurchase: boolean;
}

export const IMG_HERO = '/src/assets/images/hero_zanskar_expedition_1797933125632.jpg';
export const IMG_BACKPACK = '/src/assets/images/product_trekking_backpack_1797933126226.jpg';
export const IMG_BOOTS = '/src/assets/images/product_trekking_boots_1797933127611.jpg';
export const IMG_TENT = '/src/assets/images/product_camping_tent_1797933126686.jpg';
export const IMG_SLEEPING_BAG = '/src/assets/images/product_sleeping_bag_1797933126081.jpg';
export const IMG_JACKET = '/src/assets/images/product_hardshell_jacket_1797933125879.jpg';

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    name: 'Trekking Backpacks',
    slug: 'trekking-backpacks',
    description: 'Internal-frame expedition rucksacks built for multi-day Himalayan load carrying.',
    imageUrl: IMG_BACKPACK,
    iconKey: 'backpack',
    displayOrder: 1,
  },
  {
    name: 'Trekking Shoes',
    slug: 'trekking-shoes',
    description: 'Waterproof high-ankle leather and suede boots with high-grip mountain lugs.',
    imageUrl: IMG_BOOTS,
    iconKey: 'footprints',
    displayOrder: 2,
  },
  {
    name: 'Camping Tents',
    slug: 'camping-tents',
    description: 'Geodesic 3- and 4-season alpine shelters tested against ridge winds and snow load.',
    imageUrl: IMG_TENT,
    iconKey: 'tent',
    displayOrder: 3,
  },
  {
    name: 'Sleeping Bags',
    slug: 'sleeping-bags',
    description: 'Hydrophobic down and hollow-fibre mummy bags rated down to -20°C.',
    imageUrl: IMG_SLEEPING_BAG,
    iconKey: 'moon',
    displayOrder: 4,
  },
  {
    name: 'Trekking Jackets',
    slug: 'trekking-jackets',
    description: '3-layer waterproof hardshells and packable insulated mid-layers.',
    imageUrl: IMG_JACKET,
    iconKey: 'wind',
    displayOrder: 5,
  },
  {
    name: 'Hiking Poles',
    slug: 'hiking-poles',
    description: 'Ultralight 7075 aluminum and carbon-fibre telescopic trekking poles.',
    imageUrl: '',
    iconKey: 'poles',
    displayOrder: 6,
  },
  {
    name: 'Thermal Wear',
    slug: 'thermal-wear',
    description: 'Merino wool base layers and high-wicking fleece engineered for sub-zero mornings.',
    imageUrl: '',
    iconKey: 'thermal',
    displayOrder: 7,
  },
  {
    name: 'Headlamps & Accessories',
    slug: 'headlamps-accessories',
    description: 'Rechargeable cold-weather headlamps, dry bags, gaiters, and alpine cookware.',
    imageUrl: '',
    iconKey: 'headlamp',
    displayOrder: 8,
  },
];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    categorySlug: 'trekking-backpacks',
    name: 'Nun Kun 65L Expedition Pack',
    slug: 'nun-kun-65l-expedition-pack',
    sku: 'ZG-PK-065',
    description:
      'Dual-stay aluminum frame rucksack crafted from 420D ripstop Cordura with a detachable summit lid, bottom sleeping-bag compartment, ice-axe loops, and integrated monsoon rain cover. Tuned for 18–22 kg loads on 7–10 day crossings.',
    priceInr: 8490,
    compareAtPriceInr: 9990,
    specs: {
      Capacity: '65 Litres (+10L Collar)',
      Weight: '2.18 kg',
      Fabric: '420D Ripstop Nylon, PU 3000mm',
      Frame: 'Twin 7075 Aluminum Stays',
      Torso: 'Adjustable 42–54 cm',
      Origin: 'Assembled in Manali, HP',
    },
    images: [IMG_BACKPACK],
    visualKey: 'backpack',
    isFeatured: true,
    isBestSeller: true,
    stockQty: 28,
    lowStockThreshold: 6,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'trekking-backpacks',
    name: 'Hampta 45L Fastpack',
    slug: 'hampta-45l-fastpack',
    sku: 'ZG-PK-045',
    description:
      'Nimble alpine pack with ventilated mesh back panel, hydration sleeve, and hip-belt utility pockets. Ideal for 4–6 day teahouse and camp treks across Himachal and Uttarakhand.',
    priceInr: 5790,
    compareAtPriceInr: 6800,
    specs: {
      Capacity: '45 Litres',
      Weight: '1.46 kg',
      Fabric: '210D High-Tenacity Ripstop',
      Raincover: 'Included (High-Vis Slate)',
      Hydration: '3L Bladder Compatible',
    },
    images: [IMG_BACKPACK],
    visualKey: 'backpack',
    isFeatured: false,
    isBestSeller: false,
    stockQty: 34,
    lowStockThreshold: 8,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'trekking-shoes',
    name: 'Spiti Mid GTX High-Ankle Boot',
    slug: 'spiti-mid-gtx-boot',
    sku: 'ZG-FT-201',
    description:
      'Full-grain suede upper wrapped in a 360-degree rubber scree rand with a breathable waterproof membrane and aggressive 5mm lugs for moraine, wet granite, and packed snow.',
    priceInr: 7990,
    compareAtPriceInr: 9490,
    specs: {
      Upper: '2.0mm Hydrophobic Suede + Cordura',
      Membrane: '4-Layer Waterproof Breathable',
      Outsole: 'Dual-Density High-Grip Rubber (5mm Lug)',
      Weight: '610 g per boot (UK 9)',
      Ankle: 'Reinforced High Collar',
      Sizing: 'UK 6 – UK 11',
    },
    images: [IMG_BOOTS],
    visualKey: 'boots',
    isFeatured: true,
    isBestSeller: true,
    stockQty: 22,
    lowStockThreshold: 5,
    warehouseCode: 'IN-BLR-02',
  },
  {
    categorySlug: 'trekking-shoes',
    name: 'Roopkund Ridge Alpine Boot',
    slug: 'roopkund-ridge-alpine-boot',
    sku: 'ZG-FT-305',
    description:
      'Semi-rigid shank trekking boot engineered for high passes and strap-on crampon compatibility. Gusseted tongue blocks scree and slush through river crossings.',
    priceInr: 10990,
    compareAtPriceInr: null,
    specs: {
      Shank: 'TPU Semi-Rigid 3/4',
      Insulation: '200g Thermal Footbed Lining',
      Crampon: 'C1 / Strap-On Compatible',
      Weight: '695 g per boot (UK 9)',
    },
    images: [IMG_BOOTS],
    visualKey: 'boots',
    isFeatured: false,
    isBestSeller: false,
    stockQty: 9,
    lowStockThreshold: 4,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'camping-tents',
    name: 'Kang Yatse 2P 4-Season Tent',
    slug: 'kang-yatse-2p-4-season-tent',
    sku: 'ZG-TN-204',
    description:
      'True geodesic 4-pole structure built to shrug off 75 km/h katabatic ridge gusts and heavy overnight snow. Dual vestibules provide sheltered stove and boot storage above 4,800m.',
    priceInr: 16490,
    compareAtPriceInr: 19500,
    specs: {
      Capacity: '2 Person (Expedition)',
      Rainfly: '40D Sil-Nylon, 5000mm HH',
      Floor: '70D Ripstop Taffeta, 8000mm HH',
      Poles: '4 × 9.5mm 7001-T6 Alloy',
      PackedWeight: '3.25 kg',
      Season: '4-Season High Altitude',
    },
    images: [IMG_TENT],
    visualKey: 'tent',
    isFeatured: true,
    isBestSeller: true,
    stockQty: 14,
    lowStockThreshold: 4,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'camping-tents',
    name: 'Deori 3P All-Weather Dome',
    slug: 'deori-3p-dome-tent',
    sku: 'ZG-TN-302',
    description:
      'Spacious 3-person camp shelter with colour-coded rapid pitch poles, taped seams, and breathable mesh inner canopy for Sahyadri monsoons and Himalayan meadows.',
    priceInr: 11290,
    compareAtPriceInr: 12990,
    specs: {
      Capacity: '3 Person',
      Rainfly: '3000mm Hydrostatic Head',
      PackedWeight: '2.9 kg',
      Doors: '2 Opposite Vestibule Doors',
    },
    images: [IMG_TENT],
    visualKey: 'tent',
    isFeatured: false,
    isBestSeller: false,
    stockQty: 19,
    lowStockThreshold: 5,
    warehouseCode: 'IN-BLR-02',
  },
  {
    categorySlug: 'sleeping-bags',
    name: 'Chadar -15°C Down Mummy Bag',
    slug: 'chadar-minus-15-down-bag',
    sku: 'ZG-SB-115',
    description:
      'Box-baffle construction stuffed with 800-fill hydrophobic duck down to eliminate cold spots during mid-winter Zanskar, Kedarkantha, and base-camp expeditions.',
    priceInr: 13990,
    compareAtPriceInr: 16500,
    specs: {
      ComfortRating: '-10°C (Limit -15°C)',
      Fill: '850g 800FP Hydrophobic Down',
      Shell: '20D Pertex-Grade Ripstop Nylon',
      Weight: '1.42 kg',
      PackedSize: '21 × 36 cm (Compressed)',
    },
    images: [IMG_SLEEPING_BAG],
    visualKey: 'sleeping-bag',
    isFeatured: true,
    isBestSeller: true,
    stockQty: 16,
    lowStockThreshold: 4,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'sleeping-bags',
    name: 'Kedarkantha -5°C Synthetic Bag',
    slug: 'kedarkantha-minus-5-bag',
    sku: 'ZG-SB-005',
    description:
      'Moisture-resilient dual-layer hollow-fibre fill retains loft in damp monsoon camps and crisp autumn meadows. Includes anatomical footbox and anti-snag draft tube.',
    priceInr: 4990,
    compareAtPriceInr: 5990,
    specs: {
      ComfortRating: '0°C (Limit -5°C)',
      Fill: 'Hollow-Fibre Spiral 320 gsm',
      Weight: '1.58 kg',
      Length: '215 cm (Fits up to 6\'2")',
    },
    images: [IMG_SLEEPING_BAG],
    visualKey: 'sleeping-bag',
    isFeatured: false,
    isBestSeller: false,
    stockQty: 41,
    lowStockThreshold: 8,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'trekking-jackets',
    name: 'Stok 3L Waterproof Hardshell',
    slug: 'stok-3l-waterproof-hardshell',
    sku: 'ZG-JK-301',
    description:
      'Seam-sealed 3-layer storm shell with helmet-compatible wired hood, dual Aquaguard chest pockets accessible with a pack harness, and two-way pit zips for steep ascents.',
    priceInr: 9490,
    compareAtPriceInr: 11200,
    specs: {
      Waterproof: '20,000 mm Hydrostatic Head',
      Breathability: '20,000 g/m²/24h MVTR',
      Zippers: 'YKK AquaGuard Matte Sealed',
      Weight: '435 g (Size M)',
      Seams: '13mm Micro-Taped Throughout',
    },
    images: [IMG_JACKET],
    visualKey: 'jacket',
    isFeatured: true,
    isBestSeller: true,
    stockQty: 26,
    lowStockThreshold: 6,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'trekking-jackets',
    name: 'Pin Parvati Insulated Down Hoody',
    slug: 'pin-parvati-down-hoody',
    sku: 'ZG-JK-410',
    description:
      'Ultralight 700-fill belay and camp jacket that stuffs cleanly into its left handwarmer pocket. High collar blocks spindrift during ridge halts.',
    priceInr: 6890,
    compareAtPriceInr: 7990,
    specs: {
      Fill: '700FP Responsibly Sourced Down',
      Weight: '380 g (Size M)',
      DWR: 'PFC-Free Durable Water Repellent',
    },
    images: [IMG_JACKET],
    visualKey: 'jacket',
    isFeatured: false,
    isBestSeller: false,
    stockQty: 31,
    lowStockThreshold: 6,
    warehouseCode: 'IN-BLR-02',
  },
  {
    categorySlug: 'hiking-poles',
    name: 'Pangarchulla Carbon Lock Poles (Pair)',
    slug: 'pangarchulla-carbon-poles',
    sku: 'ZG-PL-102',
    description:
      'Three-section matte carbon-fibre trekking poles with gloved-hand lever locks, sweat-wicking cork grips, tungsten carbide tips, and interchangeable snow and mud baskets.',
    priceInr: 3290,
    compareAtPriceInr: 3990,
    specs: {
      Material: 'T700 Matte Carbon Fibre',
      Locking: 'External Aluminum Flick-Lock',
      Length: '62 cm packed / 135 cm extended',
      Weight: '215 g per pole',
      Includes: '2 Poles + Snow & Mud Baskets',
    },
    images: [],
    visualKey: 'poles',
    isFeatured: true,
    isBestSeller: false,
    stockQty: 48,
    lowStockThreshold: 10,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'thermal-wear',
    name: 'Ladakh 230 Merino Base Layer Set',
    slug: 'ladakh-230-merino-set',
    sku: 'ZG-TH-230',
    description:
      'Top-and-bottom 230 gsm superfine merino wool thermal set with flatlock anti-chafe seams and natural odour resistance for multi-day sub-zero expeditions.',
    priceInr: 4290,
    compareAtPriceInr: 4990,
    specs: {
      Fabric: '100% 18.5-Micron Merino Wool',
      Weight: '230 gsm Midweight',
      Fit: 'Next-to-Skin Athletic',
      Care: 'Cold Gentle Wash / Line Dry',
    },
    images: [],
    visualKey: 'thermal',
    isFeatured: false,
    isBestSeller: true,
    stockQty: 55,
    lowStockThreshold: 12,
    warehouseCode: 'IN-DEL-01',
  },
  {
    categorySlug: 'headlamps-accessories',
    name: 'Summit 550R Cold-Weather Headlamp',
    slug: 'summit-550r-headlamp',
    sku: 'ZG-AC-550',
    description:
      'IPX6 waterproof USB-C rechargeable headlamp delivering 550 lumens with red-light night preservation, wide camp flood, and lock mode for summit pushes.',
    priceInr: 2190,
    compareAtPriceInr: 2690,
    specs: {
      Output: '550 Lumens Max (110m Beam)',
      Battery: '1800mAh Li-Po (USB-C)',
      Runtime: '6 hrs High / 95 hrs Eco',
      Rating: 'IPX6 Storm Waterproof',
      Weight: '86 g',
    },
    images: [],
    visualKey: 'headlamp',
    isFeatured: false,
    isBestSeller: true,
    stockQty: 64,
    lowStockThreshold: 15,
    warehouseCode: 'IN-BLR-02',
  },
  {
    categorySlug: 'headlamps-accessories',
    name: 'Bhrigu 25L Roll-Top Dry Bag',
    slug: 'bhrigu-25l-dry-bag',
    sku: 'ZG-AC-025',
    description:
      'Welded TPU roll-top liner keeps sleeping bags and electronics completely dry across knee-deep river crossings and continuous Western Ghats downpours.',
    priceInr: 1290,
    compareAtPriceInr: null,
    specs: {
      Capacity: '25 Litres',
      Material: '70D TPU Laminated Ripstop',
      Rating: 'IPX7 Submersible Closure',
      Weight: '132 g',
    },
    images: [],
    visualKey: 'drybag',
    isFeatured: false,
    isBestSeller: false,
    stockQty: 72,
    lowStockThreshold: 15,
    warehouseCode: 'IN-DEL-01',
  },
];

export const SEED_REVIEWS: SeedReview[] = [
  {
    productSlug: 'nun-kun-65l-expedition-pack',
    reviewerName: 'Rohan Deshmukh',
    rating: 5,
    title: 'Carried 19 kg smoothly across Pin Bhaba',
    comment:
      'Zero shoulder hotspot even on the boulder scree descent toward Mud village. The twin aluminum stays actually transfer load to the hip belt properly, and the monsoon cover kept everything dry through a 4-hour hailstorm.',
    trekRoute: 'Pin Bhaba Pass, 4,915m',
    verifiedPurchase: true,
  },
  {
    productSlug: 'spiti-mid-gtx-boot',
    reviewerName: 'Ananya Nair',
    rating: 5,
    title: 'Rock-solid grip on wet moraine',
    comment:
      'Wore them straight from Manali on Hampta Pass with almost zero break-in. Crossed three glacial streams ankle-deep and my wool socks stayed bone dry.',
    trekRoute: 'Hampta Pass, 4,270m',
    verifiedPurchase: true,
  },
  {
    productSlug: 'kang-yatse-2p-4-season-tent',
    reviewerName: 'Vikramaditya Joshi',
    rating: 5,
    title: 'Held firm through 60 km/h gusts at base camp',
    comment:
      'Set up easily in fading light at 4,900m even with liner gloves on. Minimal condensation compared to other double-wall tents I have pitched in Ladakh.',
    trekRoute: 'Kang Yatse II Base Camp',
    verifiedPurchase: true,
  },
  {
    productSlug: 'chadar-minus-15-down-bag',
    reviewerName: 'Meera Kulkarni',
    rating: 5,
    title: 'Warm down to -18°C inside the cave camp',
    comment:
      'Paired this with a closed-cell mat on the Zanskar gorge trek and slept through the night without shivering once. Packs remarkably small inside a 65L sack.',
    trekRoute: 'Chadar Frozen River Trek',
    verifiedPurchase: true,
  },
  {
    productSlug: 'stok-3l-waterproof-hardshell',
    reviewerName: 'Arjun Malhotra',
    rating: 4,
    title: 'Pit zips make a huge difference on steep climbs',
    comment:
      'Blocked freezing wind above 4,500m and shed constant drizzle in Sikkim. Chest pockets sit nicely above the backpack sternum strap.',
    trekRoute: 'Goechala Trek, Sikkim',
    verifiedPurchase: true,
  },
  {
    productSlug: 'pangarchulla-carbon-poles',
    reviewerName: 'Siddharth Rao',
    rating: 5,
    title: 'Saved my knees on the Kuari descent',
    comment:
      'Lever locks never slipped even when leaning hard downhill with a heavy pack. Cork grips handle sweaty palms far better than foam.',
    trekRoute: 'Kuari Pass & Pangarchulla',
    verifiedPurchase: true,
  },
];
