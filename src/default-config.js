/**
 * Default editable configuration template for Sales Incentive Estimator.
 *
 * Active 5 eligible product rules:
 *  - Core Devices (per unit, IDR): iPhone (Rp 8.000), iPad (Rp 8.000), MacBook (Rp 25.000)
 *  - Aksesoris incl. Apple Watch & aksesoris lainnya (by revenue): 1%
 *  - Bolttech (by revenue, tiered by Store Bolttech Achievement %):
 *      0% – 89,9%   => 1%
 *      90% – 99,9%  => 3%
 *      100% – 114,9% => 5%
 *      115% – 999,9% => 8%
 *
 * All thresholds, targets, products, sales types, and rates remain 100% editable in UI.
 */

export const DEFAULT_TIERS = [
  { id: 'tier_1', label: '0% – 89,9%', minPct: 0, maxPct: 90, defaultBolttechRate: 1 },
  { id: 'tier_2', label: '90% – 99,9%', minPct: 90, maxPct: 100, defaultBolttechRate: 3 },
  { id: 'tier_3', label: '100% – 114,9%', minPct: 100, maxPct: 115, defaultBolttechRate: 5 },
  { id: 'tier_4', label: '115% – 999,9%', minPct: 115, maxPct: null, defaultBolttechRate: 8 }
];

export const DEFAULT_SALES_TYPES = [
  {
    id: 'reguler',
    name: 'Reguler',
    description: 'Pembayaran tunai, QRIS, debit, kartu kredit, atau voucher',
    active: true
  },
  {
    id: 'financing',
    name: 'Financing / Cicilan',
    description: 'Home Credit, Indodana, Akulaku, Kredivo, Kredit Plus',
    active: true
  },
  {
    id: 'bundling',
    name: 'Bundling',
    description: 'Transaksi paket perangkat bersama aksesoris/proteksi dalam 1 POS',
    active: true
  },
  {
    id: 'trade_in',
    name: 'Trade-In',
    description: 'Transaksi tukar tambah perangkat',
    active: true
  },
  {
    id: 'cnp',
    name: 'Click & Pick Up',
    description: 'Pesanan online diambil langsung di toko',
    active: true
  }
];

export const DEFAULT_CATEGORIES = [
  'iPhone',
  'iPad',
  'MacBook',
  'Aksesoris',
  'Bolttech'
];

function buildFlatRates(value, salesTypes, tiers) {
  const rates = {};
  for (const st of salesTypes) {
    rates[st.id] = {};
    for (const tier of tiers) {
      rates[st.id][tier.id] = value;
    }
  }
  return rates;
}

function buildBolttechTierRates(salesTypes, tiers) {
  const rates = {};
  for (const st of salesTypes) {
    rates[st.id] = {};
    for (const tier of tiers) {
      rates[st.id][tier.id] = tier.defaultBolttechRate ?? 1;
    }
  }
  return rates;
}

export function createDefaultProducts(tiers = DEFAULT_TIERS, salesTypes = DEFAULT_SALES_TYPES) {
  return [
    {
      id: 'prod_iphone',
      name: 'iPhone',
      category: 'iPhone',
      group: 'Core',
      basis: 'unit',
      baseRate: 8000,
      usesStoreTier: false,
      active: true,
      matchCategories: ['iPhone'],
      matchKeywords: ['iphone'],
      rates: buildFlatRates(8000, salesTypes, tiers)
    },
    {
      id: 'prod_ipad',
      name: 'iPad',
      category: 'iPad',
      group: 'Core',
      basis: 'unit',
      baseRate: 8000,
      usesStoreTier: false,
      active: true,
      matchCategories: ['iPad'],
      matchKeywords: ['ipad'],
      rates: buildFlatRates(8000, salesTypes, tiers)
    },
    {
      id: 'prod_macbook',
      name: 'MacBook',
      category: 'MacBook',
      group: 'Core',
      basis: 'unit',
      baseRate: 25000,
      usesStoreTier: false,
      active: true,
      matchCategories: ['MacBook'],
      matchKeywords: ['macbook', 'imac', 'mac mini', 'mac studio'],
      rates: buildFlatRates(25000, salesTypes, tiers)
    },
    {
      id: 'prod_aksesoris',
      name: 'Aksesoris (termasuk Apple Watch & Lainnya)',
      category: 'Aksesoris',
      group: 'Aksesoris',
      basis: 'revenue',
      baseRate: 1,
      usesStoreTier: false,
      active: true,
      matchCategories: ['Aksesoris'],
      matchKeywords: ['watch', 'airpods', 'adapter', 'magsafe', 'apple pencil', 'lamina', 'uniq', 'belkin', 'acmic', 'case', 'tempered'],
      rates: buildFlatRates(1, salesTypes, tiers)
    },
    {
      id: 'prod_bolttech',
      name: 'Bolttech',
      category: 'Bolttech',
      group: 'Bolttech',
      basis: 'revenue',
      baseRate: 1,
      usesStoreTier: true,
      tierMetric: 'bolttech',
      active: true,
      matchCategories: ['Bolttech'],
      matchKeywords: ['tecprotec', 'boltech', 'bolttech', 'protect'],
      rates: buildBolttechTierRates(salesTypes, tiers)
    }
  ];
}

export function createDefaultMonthConfig({
  monthKey,
  storeTarget = 10403947000,
  bolttechTarget = 244149000,
  teamMembers = []
} = {}) {
  const tiers = structuredClone(DEFAULT_TIERS);
  const salesTypes = structuredClone(DEFAULT_SALES_TYPES);
  const categories = [...DEFAULT_CATEGORIES];
  const products = createDefaultProducts(tiers, salesTypes);

  return {
    monthKey: monthKey || '',
    storeTarget: Number(storeTarget) > 0 ? Number(storeTarget) : 10403947000,
    bolttechTarget: Number(bolttechTarget) > 0 ? Number(bolttechTarget) : 244149000,
    salesValueBasis: 'Gross', // 'Gross' | 'SRP'
    tiers,
    salesTypes,
    categories,
    products,
    teamMembers: structuredClone(teamMembers),
    updatedAt: new Date().toISOString()
  };
}
