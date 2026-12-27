/**
 * Default editable configuration template for Sales Incentive Estimator.
 *
 * IMPORTANT: No incentive percentages or tier thresholds are hardcoded in the
 * calculation engine. This module only supplies an editable starting template
 * when a new month is initialized for the first time; admin can modify, add,
 * or remove every parameter from the Settings & Product Rules pages.
 */

export const DEFAULT_TIERS = [
  { id: 'tier_1', label: 'Di bawah 80%', minPct: 0, maxPct: 80, suggestedMultiplier: 0.5 },
  { id: 'tier_2', label: '80% – 89,99%', minPct: 80, maxPct: 90, suggestedMultiplier: 0.75 },
  { id: 'tier_3', label: '90% – 99,99%', minPct: 90, maxPct: 100, suggestedMultiplier: 0.9 },
  { id: 'tier_4', label: '100% – 109,99%', minPct: 100, maxPct: 110, suggestedMultiplier: 1.0 },
  { id: 'tier_5', label: '110% ke atas', minPct: 110, maxPct: null, suggestedMultiplier: 1.25 }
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
  'MacBook',
  'iPad',
  'Apple Watch',
  'Accessories Apple',
  'Accessories 3rd Party',
  'Boltech / Insurance',
  'Medpoin',
  'Operator',
  'Lainnya'
];

function buildTierRates(base, tiers, salesTypeMultipliers) {
  const rates = {};
  for (const [stId, stFactor] of Object.entries(salesTypeMultipliers)) {
    rates[stId] = {};
    for (const tier of tiers) {
      const val = base * stFactor * (tier.suggestedMultiplier ?? 1);
      rates[stId][tier.id] = base >= 100 ? Math.round(val / 500) * 500 : Number(val.toFixed(3));
    }
  }
  return rates;
}

export function createDefaultProducts(tiers = DEFAULT_TIERS) {
  const deviceFactors = {
    reguler: 1.0,
    financing: 1.15,
    bundling: 1.25,
    trade_in: 1.1,
    cnp: 0.75
  };
  const accessoryFactors = {
    reguler: 1.0,
    financing: 1.0,
    bundling: 1.2,
    trade_in: 1.0,
    cnp: 0.8
  };
  const serviceFactors = {
    reguler: 1.0,
    financing: 1.1,
    bundling: 1.2,
    trade_in: 1.0,
    cnp: 0.85
  };

  return [
    {
      id: 'prod_iphone',
      name: 'iPhone (Semua Seri)',
      category: 'iPhone',
      basis: 'revenue',
      baseRate: 0.25,
      active: true,
      matchCategories: ['iPhone'],
      matchKeywords: ['iphone'],
      rates: buildTierRates(0.25, tiers, deviceFactors)
    },
    {
      id: 'prod_macbook',
      name: 'MacBook & Mac',
      category: 'MacBook',
      basis: 'revenue',
      baseRate: 0.4,
      active: true,
      matchCategories: ['MacBook'],
      matchKeywords: ['macbook', 'imac', 'mac mini', 'mac studio'],
      rates: buildTierRates(0.4, tiers, deviceFactors)
    },
    {
      id: 'prod_ipad',
      name: 'iPad (Semua Seri)',
      category: 'iPad',
      basis: 'revenue',
      baseRate: 0.35,
      active: true,
      matchCategories: ['iPad'],
      matchKeywords: ['ipad'],
      rates: buildTierRates(0.35, tiers, deviceFactors)
    },
    {
      id: 'prod_watch',
      name: 'Apple Watch',
      category: 'Apple Watch',
      basis: 'revenue',
      baseRate: 0.45,
      active: true,
      matchCategories: ['Apple Watch'],
      matchKeywords: ['watch', 'aw '],
      rates: buildTierRates(0.45, tiers, deviceFactors)
    },
    {
      id: 'prod_acc_apple',
      name: 'Accessories Original Apple',
      category: 'Accessories Apple',
      basis: 'revenue',
      baseRate: 1.0,
      active: true,
      matchCategories: ['Accessories Apple'],
      matchKeywords: ['airpods', 'adapter', 'magsafe', 'apple pencil', 'earpods'],
      rates: buildTierRates(1.0, tiers, accessoryFactors)
    },
    {
      id: 'prod_acc_3p',
      name: 'Accessories 3rd Party (Lamina, IT, UNIQ, dll.)',
      category: 'Accessories 3rd Party',
      basis: 'revenue',
      baseRate: 1.5,
      active: true,
      matchCategories: ['Accessories 3rd Party'],
      matchKeywords: ['lamina', 'uniq', 'belkin', 'acmic', 'jbl', 'gear4', 'panzerglass', 'tempered'],
      rates: buildTierRates(1.5, tiers, accessoryFactors)
    },
    {
      id: 'prod_boltech',
      name: 'Boltech / Tecprotec Protection',
      category: 'Boltech / Insurance',
      basis: 'unit',
      baseRate: 25000,
      active: true,
      matchCategories: ['Boltech / Insurance'],
      matchKeywords: ['tecprotec', 'boltech', 'protect', 'care+'],
      rates: buildTierRates(25000, tiers, serviceFactors)
    },
    {
      id: 'prod_medpoin',
      name: 'Medpoin Attach Product',
      category: 'Medpoin',
      basis: 'unit',
      baseRate: 10000,
      active: true,
      matchCategories: ['Medpoin'],
      matchKeywords: ['medpoin', 'med '],
      rates: buildTierRates(10000, tiers, serviceFactors)
    },
    {
      id: 'prod_operator',
      name: 'Paket Operator (Telkomsel, Indosat, XL)',
      category: 'Operator',
      basis: 'unit',
      baseRate: 15000,
      active: true,
      matchCategories: ['Operator'],
      matchKeywords: ['telkomsel', 'indosat', 'xl ', 'axiata', 'simcard', 'starter pack'],
      rates: buildTierRates(15000, tiers, serviceFactors)
    },
    {
      id: 'prod_other',
      name: 'Produk Lainnya',
      category: 'Lainnya',
      basis: 'revenue',
      baseRate: 0.5,
      active: true,
      matchCategories: ['Lainnya'],
      matchKeywords: [],
      rates: buildTierRates(0.5, tiers, accessoryFactors)
    }
  ];
}

export function createDefaultMonthConfig({
  monthKey,
  storeTarget = 10403947000,
  teamMembers = []
} = {}) {
  const tiers = structuredClone(DEFAULT_TIERS);
  const salesTypes = structuredClone(DEFAULT_SALES_TYPES);
  const categories = [...DEFAULT_CATEGORIES];
  const products = createDefaultProducts(tiers);

  return {
    monthKey: monthKey || '',
    storeTarget: Number(storeTarget) > 0 ? Number(storeTarget) : 10403947000,
    salesValueBasis: 'Gross', // 'Gross' | 'SRP'
    tiers,
    salesTypes,
    categories,
    products,
    teamMembers: structuredClone(teamMembers),
    updatedAt: new Date().toISOString()
  };
}
