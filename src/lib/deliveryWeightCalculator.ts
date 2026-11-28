/**
 * Comprehensive Delivery Rate Engine & Logistics Calculator
 * Project: APON BAZAR (আপন বাজার)
 * 
 * Implements:
 * 1. Dealer Point Address -> Customer Delivery Address distance calculation (Google Maps / Haversine road model)
 * 2. 4 Delivery Modes: Motorcycle (Local), Courier, Road Cargo / Covered Van, Air Cargo
 * 3. Normal Courier (0-10 KG) with 10 weight slabs (0-0.5kg=60, 0.51-1kg=70, 1.01-2kg=90, 2.01-3kg=110, 3.01-5kg=150, 5.01-6kg=175, 6.01-7kg=200, 7.01-8kg=225, 8.01-9kg=250, 9.01-10kg=275)
 * 4. Local Heavy Delivery (10-50 KG) with FIXED distance slabs (0-0.5km=20, 0.51-1km=50, 1.01-2km=70, 2.01-3km=90, 3.01-5km=120, 5.01-10km=180) - NO distance multiplier, NO courier per-kg charge
 * 5. Heavy Cargo (50-100 KG, 100-200 KG, 200+ KG)
 * 6. Road Cargo / Covered Van & Air Cargo formula engines
 * 7. 11-step rate precedence order
 * 8. Comprehensive immutable Delivery Rate Snapshot generator
 * 9. Multi-vendor / Multi-dealer aggregation
 */

import {
  Product,
  ProductVariant,
  CartItem,
  ServiceAddress,
  SuperAdminDeliveryConfig,
  DeliveryZoneType,
  DistanceRoundingMode,
  DeliveryMode,
  DeliveryPricingCategory,
  CourierWeightSlab,
  LocalHeavyDistanceSlab,
  LocalHeavyDeliveryConfig,
  CargoWeightTierConfig,
  RoadCargoConfig,
  AirCargoConfig,
  DealerPoint,
  RiderIncentiveConfig,
  OrderDeliverySnapshot,
  WithinZonePolicyConfig,
  OutOfZonePolicyConfig,
  SpecialEmergencyChargeConfig
} from '../types';
import {
  tryResolveZoneFromAddress,
  canonicalizeZoneId,
  isSameZone,
  getZoneById,
  getZoneCenterCoordinates,
  resolveValidatedCoordinatesForZone,
  getStoredZoneRateConfig
} from '../services/DeliveryZoneService';
import {
  getProductZoneDealer,
  resolveProductPrimaryZoneId,
  getRegisteredDealers
} from '../services/DealerInventoryService';

export const DEFAULT_DEALER_POINTS: DealerPoint[] = [
  {
    id: 'DLR-THAK-001',
    name: 'M/S Rahman Enterprise',
    tradeLicenseBusinessName: 'M/S Rahman Enterprise',
    dealerOwnerName: 'মোঃ আব্দুর রহমান',
    tradeLicenseNumber: 'TRAD/THAK/2026/0192',
    dealerId: 'DLR-THAK-001',
    code: 'DLR-THAK-001',
    contactPerson: 'মোঃ আব্দুর রহমান (স্বত্বাধিকারী)',
    contactPhone: '+8801711223344',
    address: 'পুরাতন বাসস্ট্যান্ড রোড, ঠাকুরগাঁও সদর, ঠাকুরগাঁও',
    division: 'রংপুর',
    district: 'ঠাকুরগাঁও',
    upazila: 'ঠাকুরগাঁও সদর',
    zoneId: 'upz_435',
    zoneName: 'Thakurgaon Sadar Zone',
    unionOrArea: 'ঠাকুরগাঁও পৌরসভা',
    latitude: 26.0336,
    longitude: 88.4617,
    coverageRadiusKm: 25,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo']
  },
  {
    id: 'DLR-SAID-002',
    name: 'M/S Karim Traders',
    tradeLicenseBusinessName: 'M/S Karim Traders',
    dealerOwnerName: 'মোঃ করিম উদ্দিন',
    tradeLicenseNumber: 'TRAD/NIL/2026/4821',
    dealerId: 'DLR-SAID-002',
    code: 'DLR-SAID-002',
    contactPerson: 'মোঃ করিম উদ্দিন (স্বত্বাধিকারী)',
    contactPhone: '+8801712334455',
    address: 'রেলওয়ে মার্কেট, সৈয়দপুর, নীলফামারী',
    division: 'রংপুর',
    district: 'নীলফামারী',
    upazila: 'সৈয়দপুর',
    zoneId: 'upz_422',
    zoneName: 'Saidpur Zone',
    unionOrArea: 'সৈয়দপুর পৌরসভা',
    latitude: 25.7785,
    longitude: 88.8974,
    coverageRadiusKm: 25,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo']
  },
  {
    id: 'DLR-DIN-003',
    name: 'M/S Noor Traders',
    tradeLicenseBusinessName: 'M/S Noor Traders',
    dealerOwnerName: 'মোঃ নূরুল ইসলাম',
    tradeLicenseNumber: 'TRAD/DIN/2026/3310',
    dealerId: 'DLR-DIN-003',
    code: 'DLR-DIN-003',
    contactPerson: 'মোঃ নূরুল ইসলাম (স্বত্বাধিকারী)',
    contactPhone: '+8801713445566',
    address: 'বাহাদুর বাজার, দিনাজপুর সদর, দিনাজপুর',
    division: 'রংপুর',
    district: 'দিনাজপুর',
    upazila: 'দিনাজপুর সদর',
    zoneId: 'upz_412',
    zoneName: 'Dinajpur Sadar Zone',
    unionOrArea: 'দিনাজপুর পৌরসভা',
    latitude: 25.6279,
    longitude: 88.6332,
    coverageRadiusKm: 25,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo']
  },
  {
    id: 'DLR-DHK-004',
    name: 'M/S Chowdhury & Sons',
    tradeLicenseBusinessName: 'M/S Chowdhury & Sons',
    dealerOwnerName: 'কবির হোসেন চৌধুরী',
    tradeLicenseNumber: 'TRAD/DSCC/2026/8821',
    dealerId: 'DLR-DHK-004',
    code: 'DLR-DHK-004',
    contactPerson: 'কবির হোসেন চৌধুরী (স্বত্বাধিকারী)',
    contactPhone: '+8801711002233',
    address: 'প্লট ১৪, রোড ০২, মিরপুর ১০ গোলচত্বর, ঢাকা',
    division: 'ঢাকা',
    district: 'ঢাকা',
    upazila: 'মিরপুর',
    zoneId: 'upz_493',
    zoneName: 'Dhaka North City Corporation Zone',
    unionOrArea: 'মিরপুর-১০',
    latitude: 23.8069,
    longitude: 90.3687,
    coverageRadiusKm: 25,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo', 'air_cargo']
  },
  {
    id: 'DLR-CTG-005',
    name: 'M/S Al-Madina Enterprise',
    tradeLicenseBusinessName: 'M/S Al-Madina Enterprise',
    dealerOwnerName: 'আবুল কালাম',
    tradeLicenseNumber: 'TRAD/CCC/2026/1029',
    dealerId: 'DLR-CTG-005',
    code: 'DLR-CTG-005',
    contactPerson: 'আবুল কালাম (স্বত্বাধিকারী)',
    contactPhone: '+8801819223344',
    address: 'দোকান ১২, নিউ মার্কেট লেন, আন্দরকিল্লা, কোতোয়ালী, চট্টগ্রাম',
    division: 'চট্টগ্রাম',
    district: 'চট্টগ্রাম',
    upazila: 'কোতোয়ালী',
    zoneId: 'upz_498',
    zoneName: 'Chattogram City Corporation Zone',
    unionOrArea: 'আন্দরকিল্লা',
    latitude: 22.3390,
    longitude: 91.8320,
    coverageRadiusKm: 30,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo', 'air_cargo']
  },
  {
    id: 'DLR-RAJ-006',
    name: 'M/S Padma Traders',
    tradeLicenseBusinessName: 'M/S Padma Traders',
    dealerOwnerName: 'মাহবুব আলম',
    tradeLicenseNumber: 'TRAD/RCC/2026/0542',
    dealerId: 'DLR-RAJ-006',
    code: 'DLR-RAJ-006',
    contactPerson: 'মাহবুব আলম (স্বত্বাধিকারী)',
    contactPhone: '+8801712889900',
    address: 'সাহেব বাজার মেইন রোড, বোয়ালিয়া, রাজশাহী',
    division: 'রাজশাহী',
    district: 'রাজশাহী',
    upazila: 'বোয়ালিয়া',
    zoneId: 'upz_495',
    zoneName: 'Rajshahi City Corporation Zone',
    unionOrArea: 'সাহেব বাজার',
    latitude: 24.3750,
    longitude: 88.6050,
    coverageRadiusKm: 25,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo']
  },
  {
    id: 'DLR-SYL-007',
    name: 'M/S Surma Agro & Enterprise',
    tradeLicenseBusinessName: 'M/S Surma Agro & Enterprise',
    dealerOwnerName: 'ফারুক আহমেদ',
    tradeLicenseNumber: 'TRAD/SCC/2026/0912',
    dealerId: 'DLR-SYL-007',
    code: 'DLR-SYL-007',
    contactPerson: 'ফারুক আহমেদ (স্বত্বাধিকারী)',
    contactPhone: '+8801713998877',
    address: 'জিন্দাবাজার মেইন পয়েন্ট, সিলেট সদর, সিলেট',
    division: 'সিলেট',
    district: 'সিলেট',
    upazila: 'সিলেট সদর',
    zoneId: 'upz_281',
    zoneName: 'Sylhet Sadar Zone',
    unionOrArea: 'জিন্দাবাজার',
    latitude: 24.8949,
    longitude: 91.8687,
    coverageRadiusKm: 20,
    isActive: true,
    supportedModes: ['motorcycle', 'courier', 'road_cargo', 'air_cargo']
  }
];

export const DEFAULT_COURIER_SLABS: CourierWeightSlab[] = [
  { id: 'cs-1', minKg: 0, maxKg: 0.5, rateInsideDhaka: 60, rateSuburban: 90, rateOutsideDhaka: 110, label: '০ – ০.৫ কেজি' },
  { id: 'cs-2', minKg: 0.51, maxKg: 1.0, rateInsideDhaka: 70, rateSuburban: 100, rateOutsideDhaka: 120, label: '০.৫১ – ১ কেজি' },
  { id: 'cs-3', minKg: 1.01, maxKg: 2.0, rateInsideDhaka: 90, rateSuburban: 120, rateOutsideDhaka: 140, label: '১.০১ – ২ কেজি' },
  { id: 'cs-4', minKg: 2.01, maxKg: 3.0, rateInsideDhaka: 110, rateSuburban: 140, rateOutsideDhaka: 160, label: '২.০১ – ৩ কেজি' },
  { id: 'cs-5', minKg: 3.01, maxKg: 5.0, rateInsideDhaka: 150, rateSuburban: 180, rateOutsideDhaka: 200, label: '৩.০১ – ৫ কেজি' },
  { id: 'cs-6', minKg: 5.01, maxKg: 6.0, rateInsideDhaka: 175, rateSuburban: 205, rateOutsideDhaka: 225, label: '৫.০১ – ৬ কেজি' },
  { id: 'cs-7', minKg: 6.01, maxKg: 7.0, rateInsideDhaka: 200, rateSuburban: 230, rateOutsideDhaka: 250, label: '৬.০১ – ৭ কেজি' },
  { id: 'cs-8', minKg: 7.01, maxKg: 8.0, rateInsideDhaka: 225, rateSuburban: 255, rateOutsideDhaka: 275, label: '৭.০১ – ৮ কেজি' },
  { id: 'cs-9', minKg: 8.01, maxKg: 9.0, rateInsideDhaka: 250, rateSuburban: 280, rateOutsideDhaka: 300, label: '৮.০১ – ৯ কেজি' },
  { id: 'cs-10', minKg: 9.01, maxKg: 10.0, rateInsideDhaka: 275, rateSuburban: 305, rateOutsideDhaka: 330, label: '৯.০১ – ১০ কেজি' }
];

export const DEFAULT_LOCAL_HEAVY_CONFIG: LocalHeavyDeliveryConfig = {
  enabled: true,
  minWeightKg: 10,
  maxWeightKg: 50,
  maxDistanceKm: 10,
  slabs: [
    { id: 'lh-1', minKm: 0, maxKm: 0.5, charge: 20, label: '০ – ০.৫ কিমি (৳২০)' },
    { id: 'lh-2', minKm: 0.51, maxKm: 1.0, charge: 50, label: '০.৫১ – ১ কিমি (৳৫০)' },
    { id: 'lh-3', minKm: 1.01, maxKm: 2.0, charge: 70, label: '১.০১ – ২ কিমি (৳৭০)' },
    { id: 'lh-4', minKm: 2.01, maxKm: 3.0, charge: 90, label: '২.০১ – ৩ কিমি (৳৯০)' },
    { id: 'lh-5', minKm: 3.01, maxKm: 5.0, charge: 120, label: '৩.০১ – ৫ কিমি (৳১২০)' },
    { id: 'lh-6', minKm: 5.01, maxKm: 10.0, charge: 180, label: '৫.০১ – ১০ কিমি (৳১৮০)' }
  ],
  beyondMaxDistancePolicy: 'road_cargo'
};

export const DEFAULT_CARGO_TIERS: CargoWeightTierConfig[] = [
  {
    id: 'cg-tier-1',
    name: 'Heavy Cargo (50-100 KG)',
    nameBn: 'হেভি কার্গো (৫০–১০০ কেজি)',
    minKg: 50.01,
    maxKg: 100,
    baseCharge: 350,
    perKgCharge: 8,
    perKmCharge: 4,
    minTotalCharge: 400,
    requiresCustomQuote: false
  },
  {
    id: 'cg-tier-2',
    name: 'Heavy Road Transport (100-200 KG)',
    nameBn: 'হেভি রোড ট্রান্সপোর্ট (১০০–২০০ কেজি)',
    minKg: 100.01,
    maxKg: 200,
    baseCharge: 700,
    perKgCharge: 6,
    perKmCharge: 5,
    minTotalCharge: 800,
    requiresCustomQuote: false
  },
  {
    id: 'cg-tier-3',
    name: 'Bulk Custom Transport (200+ KG)',
    nameBn: 'বাল্ক কাস্টম ট্রান্সপোর্ট (২০০+ কেজি)',
    minKg: 200.01,
    maxKg: 10000,
    baseCharge: 1500,
    perKgCharge: 5,
    perKmCharge: 6,
    minTotalCharge: 1800,
    requiresCustomQuote: true
  }
];

export const DEFAULT_ROAD_CARGO_CONFIG: RoadCargoConfig = {
  enabled: true,
  basePickupFee: 150,
  hubHandlingFee: 100,
  perKgRate: 6,
  perKmRate: 4,
  destinationHandlingFee: 100,
  lastMileFee: 150,
  minimumCharge: 450
};

export const DEFAULT_AIR_CARGO_CONFIG: AirCargoConfig = {
  enabled: true,
  dealerToAirportFee: 200,
  departureAirportHandlingFee: 150,
  airFreightPerKgRate: 45,
  minimumFreightCharge: 500,
  destinationAirportHandlingFee: 150,
  finalLastMileFee: 250
};

export const DEFAULT_RIDER_INCENTIVE: RiderIncentiveConfig = {
  baseFeePerOrder: 35,
  extraPerKmFee: 6,
  heavyWeightBonusKg10To50: 45,
  heavyWeightBonusKg50Plus: 120
};

export const DEFAULT_WITHIN_ZONE_POLICY: WithinZonePolicyConfig = {
  enabled: true,
  localRegularEnabled: true,
  localHeavyEnabled: true,
  baseCharge: 50
};

export const DEFAULT_OUT_OF_ZONE_POLICY: OutOfZonePolicyConfig = {
  enabled: true,
  courierEnabled: true,
  roadCargoEnabled: true,
  customQuoteEnabled: true
};

export const DEFAULT_SPECIAL_EMERGENCY_CHARGE: SpecialEmergencyChargeConfig = {
  enabled: false,
  amount: 0,
  label: 'Special / Emergency Delivery Surcharge',
  labelBn: 'জরুরি / বিশেষ ডেলিভারি চার্জ'
};

export const DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG: SuperAdminDeliveryConfig = {
  id: 'delivery-config-v2',
  version: 2,
  updatedAt: new Date().toISOString(),
  updatedBy: 'SUPER_ADMIN',
  status: 'active',
  emergencyNotice: '',
  withinZonePolicy: DEFAULT_WITHIN_ZONE_POLICY,
  outOfZonePolicy: DEFAULT_OUT_OF_ZONE_POLICY,
  specialEmergencyCharge: DEFAULT_SPECIAL_EMERGENCY_CHARGE,
  zoneConfigs: {},
  zones: {
    inside_dhaka: {
      id: 'inside_dhaka',
      name: 'Inside Dhaka',
      nameBn: 'ঢাকা মেট্রো (Inside Dhaka)',
      enabled: true,
      baseCharge: 60,
      insidePaurashavaRate: 60,
      outsidePaurashavaRate: 70,
      weightRates: {
        weight0To500g: 60,
        weight500gTo1kg: 70,
        weight1To2kg: 90,
        weightAbove2kgPerKg: 20
      }
    },
    suburban_dhaka: {
      id: 'suburban_dhaka',
      name: 'Suburban / Near Dhaka',
      nameBn: 'ঢাকা উপশহর ও পার্শ্ববর্তী (Suburban Dhaka)',
      enabled: true,
      baseCharge: 100,
      insidePaurashavaRate: 100,
      outsidePaurashavaRate: 110,
      weightRates: {
        weight0To500g: 90,
        weight500gTo1kg: 100,
        weight1To2kg: 120,
        weightAbove2kgPerKg: 25
      }
    },
    outside_dhaka: {
      id: 'outside_dhaka',
      name: 'Outside Dhaka',
      nameBn: 'ঢাকার বাইরে (Outside Dhaka)',
      enabled: true,
      baseCharge: 120,
      insidePaurashavaRate: 120,
      outsidePaurashavaRate: 140,
      weightRates: {
        weight0To500g: 110,
        weight500gTo1kg: 120,
        weight1To2kg: 150,
        weightAbove2kgPerKg: 30
      }
    }
  },
  distanceRule: {
    enabled: true,
    baseDistanceKm: 1,
    extraPerKmCharge: 15,
    roundingMode: 'round_up',
    maxDistanceKm: 50
  },
  paurashavaRule: {
    enabled: true,
    insidePaurashavaBaseModifier: 0,
    outsidePaurashavaSurcharge: 15
  },
  defaultWeightRates: {
    weight0To500g: 60,
    weight500gTo1kg: 70,
    weight1To2kg: 100,
    weightAbove2kgPerKg: 25
  },
  courierSlabs: DEFAULT_COURIER_SLABS,
  localHeavyConfig: DEFAULT_LOCAL_HEAVY_CONFIG,
  cargoTiers: DEFAULT_CARGO_TIERS,
  roadCargoConfig: DEFAULT_ROAD_CARGO_CONFIG,
  airCargoConfig: DEFAULT_AIR_CARGO_CONFIG,
  dealerPoints: DEFAULT_DEALER_POINTS,
  riderIncentive: DEFAULT_RIDER_INCENTIVE,
  auditLogs: []
};

export const getStoredDeliveryConfig = (): SuperAdminDeliveryConfig => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem('tomshopbd_delivery_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG,
          ...parsed,
          withinZonePolicy: { ...DEFAULT_WITHIN_ZONE_POLICY, ...parsed.withinZonePolicy },
          outOfZonePolicy: { ...DEFAULT_OUT_OF_ZONE_POLICY, ...parsed.outOfZonePolicy },
          specialEmergencyCharge: { ...DEFAULT_SPECIAL_EMERGENCY_CHARGE, ...parsed.specialEmergencyCharge },
          zoneConfigs: parsed.zoneConfigs || {},
          zones: {
            inside_dhaka: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.zones.inside_dhaka, ...parsed.zones?.inside_dhaka },
            suburban_dhaka: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.zones.suburban_dhaka, ...parsed.zones?.suburban_dhaka },
            outside_dhaka: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.zones.outside_dhaka, ...parsed.zones?.outside_dhaka }
          },
          distanceRule: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.distanceRule, ...parsed.distanceRule },
          paurashavaRule: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.paurashavaRule, ...parsed.paurashavaRule },
          defaultWeightRates: { ...DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG.defaultWeightRates, ...parsed.defaultWeightRates },
          courierSlabs: parsed.courierSlabs && parsed.courierSlabs.length > 0 ? parsed.courierSlabs : DEFAULT_COURIER_SLABS,
          localHeavyConfig: parsed.localHeavyConfig ? { ...DEFAULT_LOCAL_HEAVY_CONFIG, ...parsed.localHeavyConfig } : DEFAULT_LOCAL_HEAVY_CONFIG,
          cargoTiers: parsed.cargoTiers && parsed.cargoTiers.length > 0 ? parsed.cargoTiers : DEFAULT_CARGO_TIERS,
          roadCargoConfig: parsed.roadCargoConfig ? { ...DEFAULT_ROAD_CARGO_CONFIG, ...parsed.roadCargoConfig } : DEFAULT_ROAD_CARGO_CONFIG,
          airCargoConfig: parsed.airCargoConfig ? { ...DEFAULT_AIR_CARGO_CONFIG, ...parsed.airCargoConfig } : DEFAULT_AIR_CARGO_CONFIG,
          dealerPoints: parsed.dealerPoints && parsed.dealerPoints.length > 0 ? parsed.dealerPoints : DEFAULT_DEALER_POINTS,
          riderIncentive: parsed.riderIncentive ? { ...DEFAULT_RIDER_INCENTIVE, ...parsed.riderIncentive } : DEFAULT_RIDER_INCENTIVE,
          auditLogs: parsed.auditLogs || []
        };
      }
    }
  } catch (e) {
    console.error('Failed to load stored delivery config:', e);
  }
  return DEFAULT_SUPER_ADMIN_DELIVERY_CONFIG;
};

export const saveStoredDeliveryConfig = (config: SuperAdminDeliveryConfig): { success: boolean; message: string } => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem('tomshopbd_delivery_config', JSON.stringify(config));
      return { success: true, message: 'ডেলিভারি চার্জ কনফিগারেশন সফলভাবে সংরক্ষিত হয়েছে।' };
    }
  } catch (e) {
    console.error('Failed to save delivery config:', e);
    return { success: false, message: 'সংরক্ষণ ব্যর্থ হয়েছে।' };
  }
  return { success: true, message: 'সংরক্ষিত হয়েছে।' };
};

export const validateDeliveryConfig = (config: SuperAdminDeliveryConfig): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];
  
  if (!config) {
    return { isValid: false, errors: ['কনফিগারেশন পাওয়া যায়নি'] };
  }

  if (config.distanceRule.baseDistanceKm <= 0) {
    errors.push('বেস দূরত্ব (Base Distance) অবশ্যই ০ এর চেয়ে বেশি হতে হবে (যেমন ১ কিমি)');
  }
  if (config.distanceRule.extraPerKmCharge < 0) {
    errors.push('প্রতি অতিরিক্ত কিমি চার্জ (Extra per KM Charge) ঋণাত্মক হতে পারবে না');
  }

  const zoneKeys: DeliveryZoneType[] = ['inside_dhaka', 'suburban_dhaka', 'outside_dhaka'];
  for (const key of zoneKeys) {
    const zone = config.zones[key];
    if (!zone) {
      errors.push(`জোন '${key}' কনফিগারেশন বিদ্যমান নেই`);
      continue;
    }
    if (zone.baseCharge < 0) errors.push(`${zone.nameBn}: বেস ডেলিভারি চার্জ ঋণাত্মক হতে পারবে না`);
    if (zone.insidePaurashavaRate < 0) errors.push(`${zone.nameBn}: পৌরসভা রেট ঋণাত্মক হতে পারবে না`);
    if (zone.outsidePaurashavaRate < 0) errors.push(`${zone.nameBn}: পৌরসভার বাইরের রেট ঋণাত্মক হতে পারবে না`);
  }

  // Validate Courier slabs: minKg <= maxKg, rates >= 0
  if (config.courierSlabs) {
    for (let i = 0; i < config.courierSlabs.length; i++) {
      const slab = config.courierSlabs[i];
      if (slab.minKg >= slab.maxKg) {
        errors.push(`কুরিয়ার স্ল্যাব ${slab.label}: শুরু ওজন (${slab.minKg}) শেষ ওজনের (${slab.maxKg}) চেয়ে ছোট হতে হবে`);
      }
      if (slab.rateInsideDhaka < 0 || slab.rateSuburban < 0 || slab.rateOutsideDhaka < 0) {
        errors.push(`কুরিয়ার স্ল্যাব ${slab.label}: রেট ঋণাত্মক হতে পারবে না`);
      }
    }
  }

  // Validate Local Heavy distance slabs: minKm <= maxKm, charge >= 0
  if (config.localHeavyConfig?.slabs) {
    for (const slab of config.localHeavyConfig.slabs) {
      if (slab.minKm >= slab.maxKm) {
        errors.push(`লোকাল হেভি স্ল্যাব ${slab.label}: শুরু দূরত্ব (${slab.minKm}) শেষ দূরত্বের (${slab.maxKm}) চেয়ে ছোট হতে হবে`);
      }
      if (slab.charge < 0) {
        errors.push(`লোকাল হেভি স্ল্যাব ${slab.label}: চার্জ ঋণাত্মক হতে পারবে না`);
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

export const applyDistanceRounding = (distanceKm: number, mode: DistanceRoundingMode): number => {
  if (distanceKm <= 0) return 0;
  switch (mode) {
    case 'round_up':
      return Math.ceil(distanceKm);
    case 'round_down':
      return Math.floor(distanceKm);
    case 'exact':
    default:
      return Number(distanceKm.toFixed(2));
  }
};

/**
 * Calculates road distance between Dealer Point and Customer Address in KM.
 * Uses realistic Haversine formula with a 1.28 road winding multiplier.
 */
export const calculateRoadDistanceKm = (
  dealerLat?: number,
  dealerLng?: number,
  customerLat?: number,
  customerLng?: number,
  fallbackKm: number = 1
): { distanceKm: number; method: 'google_maps' | 'haversine_road' | 'manual' } => {
  if (
    dealerLat !== undefined &&
    dealerLng !== undefined &&
    customerLat !== undefined &&
    customerLng !== undefined &&
    dealerLat !== 0 &&
    dealerLng !== 0 &&
    customerLat !== 0 &&
    customerLng !== 0
  ) {
    const toRad = (v: number) => (v * Math.PI) / 180;
    const R = 6371; // Earth radius in KM
    const dLat = toRad(customerLat - dealerLat);
    const dLon = toRad(customerLng - dealerLng);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(dealerLat)) * Math.cos(toRad(customerLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const straightKm = R * c;
    const roadKm = Number((straightKm * 1.28).toFixed(2));
    return {
      distanceKm: Math.max(0.2, roadKm),
      method: 'haversine_road'
    };
  }
  return {
    distanceKm: Math.max(0.1, Number(fallbackKm) || 1),
    method: 'manual'
  };
};

/**
 * Resolves the closest active Dealer Point for the customer address using canonical Zone ID first.
 */
export const resolveNearestDealerPoint = (
  customerAddress?: ServiceAddress | null,
  dealerPointsArg?: DealerPoint[]
): DealerPoint => {
  const points = (dealerPointsArg && dealerPointsArg.length > 0) ? dealerPointsArg : DEFAULT_DEALER_POINTS;
  const activePoints = points.filter(p => p.isActive);
  if (activePoints.length === 0) return points[0] || DEFAULT_DEALER_POINTS[0];

  if (!customerAddress) return activePoints[0];

  // 1. Canonical Zone ID match first (1 Upazila = 1 Zone)
  const customerZone = tryResolveZoneFromAddress(customerAddress);
  const custZoneId = customerZone?.zone_id || canonicalizeZoneId(customerAddress.zoneId);
  const validCustomerCoords = resolveValidatedCoordinatesForZone(
    customerAddress.latitude,
    customerAddress.longitude,
    customerZone || customerAddress
  );

  if (custZoneId) {
    const exactZonePoints = activePoints.filter((p) => {
      const pZoneId =
        canonicalizeZoneId(p.zoneId) ||
        tryResolveZoneFromAddress({ upazila: p.upazila, district: p.district, division: p.division })?.zone_id;
      return isSameZone(pZoneId, custZoneId);
    });
    if (exactZonePoints.length > 0) {
      return [...exactZonePoints].sort((a, b) => {
        const aCoords = resolveValidatedCoordinatesForZone(a.latitude, a.longitude, custZoneId);
        const bCoords = resolveValidatedCoordinatesForZone(b.latitude, b.longitude, custZoneId);
        return (
          calculateRoadDistanceKm(aCoords.lat, aCoords.lng, validCustomerCoords.lat, validCustomerCoords.lng).distanceKm -
          calculateRoadDistanceKm(bCoords.lat, bCoords.lng, validCustomerCoords.lat, validCustomerCoords.lng).distanceKm
        );
      })[0];
    }
  }

  const custUpz = (customerAddress.upazila || '').trim().toLowerCase();
  const custDist = (customerAddress.district || '').trim().toLowerCase();
  const custDiv = (customerAddress.division || '').trim().toLowerCase();

  // 2. Direct match by upazila text
  if (custUpz) {
    const upzMatch = activePoints.find((p) => p.upazila.toLowerCase() === custUpz || custUpz.includes(p.upazila.toLowerCase()));
    if (upzMatch) return upzMatch;
  }

  // 3. Direct match by district
  if (custDist) {
    const distMatch = activePoints.find(p => p.district.toLowerCase() === custDist || custDist.includes(p.district.toLowerCase()));
    if (distMatch) return distMatch;
  }

  // 4. Direct match by division
  if (custDiv) {
    const divMatch = activePoints.find(p => p.division.toLowerCase() === custDiv || custDiv.includes(p.division.toLowerCase()));
    if (divMatch) return divMatch;
  }

  // 5. Closest by validated coordinates if available
  return [...activePoints].sort((a, b) => {
    const aZone = a.zoneId || { upazila: a.upazila, district: a.district, division: a.division };
    const bZone = b.zoneId || { upazila: b.upazila, district: b.district, division: b.division };
    const aCoords = resolveValidatedCoordinatesForZone(a.latitude, a.longitude, aZone);
    const bCoords = resolveValidatedCoordinatesForZone(b.latitude, b.longitude, bZone);
    return (
      calculateRoadDistanceKm(aCoords.lat, aCoords.lng, validCustomerCoords.lat, validCustomerCoords.lng).distanceKm -
      calculateRoadDistanceKm(bCoords.lat, bCoords.lng, validCustomerCoords.lat, validCustomerCoords.lng).distanceKm
    );
  })[0];
};

export const resolveDeliveryZone = (
  addressOrDivision?: ServiceAddress | string | null,
  districtArg?: string
): {
  zoneId: DeliveryZoneType;
  zoneName: string;
  zoneNameBn: string;
  district: string;
  upazila: string;
  isPaurashava: boolean;
} => {
  let division = '';
  let district = '';
  let upazila = '';
  let unionName = '';
  let isPaurashava = true;

  if (typeof addressOrDivision === 'string') {
    division = addressOrDivision;
    district = districtArg || '';
  } else if (addressOrDivision && typeof addressOrDivision === 'object') {
    division = addressOrDivision.division || '';
    district = addressOrDivision.district || '';
    upazila = addressOrDivision.upazila || '';
    unionName = addressOrDivision.unionName || '';
    if (addressOrDivision.isPaurashava !== undefined) {
      isPaurashava = Boolean(addressOrDivision.isPaurashava);
    } else {
      const combined = `${unionName} ${addressOrDivision.area || ''}`.toLowerCase();
      if (
        combined.includes('পৌরসভা') ||
        combined.includes('pourashava') ||
        combined.includes('paurashava') ||
        combined.includes('municipality') ||
        combined.includes('সিটি') ||
        combined.includes('কর্পোরেশন')
      ) {
        isPaurashava = true;
      } else if (combined.includes('ইউনিয়ন') || combined.includes('union') || combined.includes('গ্রাম')) {
        isPaurashava = false;
      } else {
        isPaurashava = true;
      }
    }
  }

  const divLower = division.trim().toLowerCase();
  const distLower = district.trim().toLowerCase();
  const upaLower = upazila.trim().toLowerCase();

  const suburbanDistricts = [
    'গাজীপুর', 'gazipur',
    'নারায়ণগঞ্জ', 'narayanganj',
    'মুন্সীগঞ্জ', 'munshiganj',
    'মানিকগঞ্জ', 'manikganj',
    'নরসিংদী', 'narsingdi'
  ];

  const suburbanDhakaUpazilas = [
    'সাভার', 'savar',
    'কেরানীগঞ্জ', 'keraniganj',
    'ধামরাই', 'dhamrai',
    'নবাবগঞ্জ', 'nawabganj',
    'দোহার', 'dohar',
    'আশুলিয়া', 'ashulia'
  ];

  const isDhakaDistrict = distLower.includes('ঢাকা') || distLower.includes('dhaka');
  const isDhakaDivision = divLower.includes('ঢাকা') || divLower.includes('dhaka');

  let zoneId: DeliveryZoneType = 'outside_dhaka';
  let zoneName = 'Outside Dhaka';
  let zoneNameBn = 'ঢাকার বাইরে';

  if (isDhakaDistrict) {
    const isSuburbanUpa = suburbanDhakaUpazilas.some((u) => upaLower.includes(u));
    if (isSuburbanUpa) {
      zoneId = 'suburban_dhaka';
      zoneName = 'Suburban / Near Dhaka';
      zoneNameBn = 'ঢাকা উপশহর ও পার্শ্ববর্তী';
    } else {
      zoneId = 'inside_dhaka';
      zoneName = 'Inside Dhaka';
      zoneNameBn = 'ঢাকা মেট্রো';
    }
  } else if (suburbanDistricts.some((d) => distLower.includes(d))) {
    zoneId = 'suburban_dhaka';
    zoneName = 'Suburban / Near Dhaka';
    zoneNameBn = 'ঢাকা উপশহর ও পার্শ্ববর্তী';
  } else if (!distLower && isDhakaDivision) {
    zoneId = 'inside_dhaka';
    zoneName = 'Inside Dhaka';
    zoneNameBn = 'ঢাকা মেট্রো';
  }

  return {
    zoneId,
    zoneName,
    zoneNameBn,
    district,
    upazila,
    isPaurashava
  };
};

export const isClothingCategory = (
  category?: string,
  categoryId?: string,
  categoryName?: string
): boolean => {
  const candidates = [category, categoryId, categoryName]
    .filter(Boolean)
    .map((val) => String(val).toLowerCase().trim());

  if (candidates.length === 0) return false;

  return candidates.some(
    (c) =>
      c === 'cat-clothing-fashion' ||
      c === 'clothing-fashion' ||
      c.includes('clothing') ||
      c.includes('fashion') ||
      c.includes('পোশাক') ||
      c.includes('ক্লথিং') ||
      c.includes('ফ্যাশন') ||
      c.includes('t-shirt') ||
      c.includes('shirt') ||
      c.includes('panjabi') ||
      c.includes('saree') ||
      c.includes('jeans') ||
      c.includes('apparel')
  );
};

export const parseWeightToGrams = (
  weight?: string | number | null,
  fallbackKg?: number | null
): number => {
  if (weight !== undefined && weight !== null && weight !== '') {
    if (typeof weight === 'number') {
      if (weight <= 0) {
        // fall through
      } else if (weight <= 15) {
        return Math.round(weight * 1000);
      } else {
        return Math.round(weight);
      }
    } else {
      const str = String(weight).trim().toLowerCase();
      if (str.includes('kg') || str.includes('কেজি')) {
        const num = parseFloat(str.replace(/[^0-9.]/g, ''));
        if (!isNaN(num) && num > 0) return Math.round(num * 1000);
      }
      const num = parseFloat(str.replace(/[^0-9.]/g, ''));
      if (!isNaN(num) && num > 0) {
        if (num <= 15 && !str.includes('g') && !str.includes('gm')) {
          return Math.round(num * 1000);
        }
        return Math.round(num);
      }
    }
  }

  if (fallbackKg && fallbackKg > 0) {
    return Math.round(fallbackKg * 1000);
  }

  return 250;
};

export const formatWeightDisplay = (grams: number): string => {
  if (grams >= 1000) {
    const kg = Number((grams / 1000).toFixed(2));
    return `${kg} kg`;
  }
  return `${Math.round(grams)}g`;
};

export const resolveVariantWeightGrams = (
  variant?: ProductVariant | null,
  product?: Product | null
): number => {
  if (variant) {
    if (variant.weightGrams && variant.weightGrams > 0) {
      return Math.round(variant.weightGrams);
    }
    if (variant.weight !== undefined && variant.weight !== null) {
      return parseWeightToGrams(variant.weight, variant.weightKg || product?.weightKg);
    }
    if (variant.weightKg && variant.weightKg > 0) {
      return Math.round(variant.weightKg * 1000);
    }
  }

  if (product?.weightKg && product.weightKg > 0) {
    return Math.round(product.weightKg * 1000);
  }

  return 250;
};

export const calculateItemTotalWeight = (
  variant?: ProductVariant | null,
  quantity: number = 1,
  product?: Product | null
): {
  unitWeightGrams: number;
  totalWeightGrams: number;
  unitWeightDisplay: string;
  totalWeightDisplay: string;
} => {
  const safeQty = Math.max(1, Number(quantity) || 1);
  const unitWeightGrams = resolveVariantWeightGrams(variant, product);
  const totalWeightGrams = unitWeightGrams * safeQty;

  return {
    unitWeightGrams,
    totalWeightGrams,
    unitWeightDisplay: formatWeightDisplay(unitWeightGrams),
    totalWeightDisplay: formatWeightDisplay(totalWeightGrams)
  };
};

export interface CourierDeliveryResult {
  deliveryCategory: DeliveryPricingCategory;
  baseCharge: number;
  weightSurcharge: number;
  distanceCharge: number;
  paurashavaSurcharge: number;
  handlingCharge: number;
  specialCharge: number;
  isCustomQuote: boolean;
  totalDeliveryCharge: number;
  totalWeightGrams: number;
  totalWeightKg: number;
  totalWeightDisplay: string;
  isDhaka: boolean;
  zone: DeliveryZoneType;
  zoneName: string;
  zoneNameBn: string;
  isPaurashava: boolean;
  weightSlabLabel: string;
  distanceKm: number;
  effectiveDistanceKm: number;
  isOverweight: boolean;
  extraKg: number;
  rateBreakdown: string;
  deliveryMode: DeliveryMode;
  deliveryModeLabel: string;
  appliedRule: string;
  dealerPoint: DealerPoint;
  deliverySnapshot: OrderDeliverySnapshot;
}

/**
 * CENTRALIZED DELIVERY CALCULATION ENGINE
 * 
 * Strict 11-step rate precedence order:
 * 1. Manual/Admin Override
 * 2. Product-Specific Delivery Rule
 * 3. Category-Specific Delivery Rule
 * 4. Delivery-Mode-Specific Rule
 * 5. Weight-Based Rule (Courier 0-10kg, Local Heavy 10-50kg, Cargo 50kg+)
 * 6. Local Distance/Zone Rule (Inside Dhaka, Suburban, Outside Dhaka, Pourashava)
 * 7. Courier Rate
 * 8. Cargo Rate
 * 9. Road Transport Rate
 * 10. Air Cargo Rate
 * 11. Global Default Rate
 */
export const calculateCourierShippingCharge = (
  totalWeightGrams: number,
  address?: ServiceAddress | null,
  productBaseCost?: number,
  distanceKmArg?: number,
  customConfig?: SuperAdminDeliveryConfig,
  preferredMode?: DeliveryMode,
  specificDealerPoint?: DealerPoint,
  ruleOverride?: { isFixed: boolean; fixedCharge: number; ruleName: string },
  pricingCategoryOverride?: DeliveryPricingCategory
): CourierDeliveryResult => {
  const config = customConfig || getStoredDeliveryConfig();
  const zoneInfo = resolveDeliveryZone(address);
  const zone = (config.zones && config.zones[zoneInfo.zoneId]) || config.zones.inside_dhaka;

  // Priority Step 1: Validate customer delivery zone
  const customerCanonicalZone = tryResolveZoneFromAddress(address);
  const customerCanonicalZoneId = customerCanonicalZone?.zone_id || canonicalizeZoneId(address?.zoneId);

  // Priority Step 2: Validate dealer pickup zone
  const dealerPoint = specificDealerPoint || resolveNearestDealerPoint(address, config.dealerPoints);
  const dealerCanonicalZone =
    (dealerPoint.zoneId ? tryResolveZoneFromAddress({ zoneId: dealerPoint.zoneId }) : undefined) ||
    tryResolveZoneFromAddress({ upazila: dealerPoint.upazila, district: dealerPoint.district, division: dealerPoint.division });
  const dealerCanonicalZoneId = dealerCanonicalZone?.zone_id || canonicalizeZoneId(dealerPoint.zoneId);

  // Priority Step 3: Determine Same-Zone vs Out-of-Zone STRICTLY by Zone IDs (never overridden by weight)
  const zoneIdsMatch = Boolean(
    customerCanonicalZoneId &&
    dealerCanonicalZoneId &&
    isSameZone(customerCanonicalZoneId, dealerCanonicalZoneId)
  );
  const deliveryCategory: DeliveryPricingCategory =
    pricingCategoryOverride || (zoneIdsMatch ? 'WITHIN_ZONE' : 'OUT_OF_ZONE');

  // Display Zone Labels: Within-Zone NEVER displays misleading "ঢাকার বাইরে"
  const effectiveDisplayZoneName =
    deliveryCategory === 'WITHIN_ZONE' && customerCanonicalZone
      ? customerCanonicalZone.zone_name
      : customerCanonicalZone?.zone_name || zoneInfo.zoneName;
  const effectiveDisplayZoneNameBn =
    deliveryCategory === 'WITHIN_ZONE' && customerCanonicalZone
      ? customerCanonicalZone.zone_name_bn
      : customerCanonicalZone
      ? `${customerCanonicalZone.zone_name_bn} (${zoneInfo.zoneNameBn})`
      : zoneInfo.zoneNameBn;

  // Priority Step 4: Select matching pricing configuration (Within-Zone vs Out-of-Zone)
  const zoneOverride = customerCanonicalZoneId ? config.zoneConfigs?.[customerCanonicalZoneId] : undefined;
  const withinZoneEnabled = (config.withinZonePolicy?.enabled ?? true) && (zoneOverride?.withinZoneEnabled ?? true);
  const outOfZoneEnabled = (config.outOfZonePolicy?.enabled ?? true) && (zoneOverride?.outOfZoneEnabled ?? true);
  const storedZoneRates = getStoredZoneRateConfig();

  // Validate coordinates against zones to prevent stale Dhaka / 68.7 KM cross-district distances
  const validDealerCoords = resolveValidatedCoordinatesForZone(
    dealerPoint.latitude,
    dealerPoint.longitude,
    dealerCanonicalZone || {
      zoneId: dealerCanonicalZoneId,
      upazila: dealerPoint.upazila,
      district: dealerPoint.district,
      division: dealerPoint.division
    }
  );
  const validCustomerCoords = resolveValidatedCoordinatesForZone(
    address?.latitude,
    address?.longitude,
    customerCanonicalZone || address
  );

  const distanceCalc = calculateRoadDistanceKm(
    validDealerCoords.lat,
    validDealerCoords.lng,
    validCustomerCoords.lat,
    validCustomerCoords.lng,
    distanceKmArg !== undefined && distanceKmArg >= 0 ? distanceKmArg : (address?.distanceKm || 1)
  );

  let rawDistance =
    distanceKmArg !== undefined && distanceKmArg >= 0
      ? distanceKmArg
      : address?.distanceKm !== undefined && address.distanceKm > 0
      ? address.distanceKm
      : distanceCalc.distanceKm;

  if (deliveryCategory === 'WITHIN_ZONE' && distanceKmArg === undefined && !address?.distanceKm && rawDistance > 25) {
    // Safety guard: same-zone coordinate distance should never exceed realistic upazila bounds
    const center = getZoneCenterCoordinates(customerCanonicalZone || dealerCanonicalZone);
    rawDistance = calculateRoadDistanceKm(center.lat, center.lng, validCustomerCoords.lat, validCustomerCoords.lng, 1).distanceKm;
  }

  const effectiveDistance = applyDistanceRounding(rawDistance, config.distanceRule?.roundingMode || 'round_up');
  const totalWeightKg = Number((totalWeightGrams / 1000).toFixed(2));
  const totalWeightDisplay = formatWeightDisplay(totalWeightGrams);

  // Delivery Mode Independence: Select logistics vehicle/mode from weight, dimensions, vehicle capacity, & distance
  // WITHOUT altering geographical pricing classification (WITHIN_ZONE vs OUT_OF_ZONE).
  let resolvedMode: DeliveryMode = preferredMode || 'courier';
  if (!preferredMode) {
    if (totalWeightKg <= 10) {
      if (deliveryCategory === 'WITHIN_ZONE' && effectiveDistance <= 5) {
        resolvedMode = 'motorcycle';
      } else {
        resolvedMode = 'courier';
      }
    } else if (totalWeightKg > 10 && totalWeightKg <= 50) {
      const maxLocalKm = config.localHeavyConfig?.maxDistanceKm || 10;
      const canUseRiderLocalHeavy =
        deliveryCategory === 'WITHIN_ZONE' &&
        totalWeightKg <= 25 &&
        effectiveDistance <= maxLocalKm &&
        (config.withinZonePolicy?.localHeavyEnabled ?? true);
      resolvedMode = canUseRiderLocalHeavy ? 'motorcycle' : 'road_cargo';
    } else {
      resolvedMode = 'road_cargo';
    }
  }

  // Rule Override (Manual Admin or Fixed Product/Category Rule)
  if (ruleOverride && ruleOverride.isFixed) {
    const fixedCharge = ruleOverride.fixedCharge;
    const rateBreakdown = `${ruleOverride.ruleName}: ৳${fixedCharge} (স্থির রেট)`;
    const snapshot: OrderDeliverySnapshot = {
      deliveryZone: zoneInfo.zoneId,
      deliveryZoneName: effectiveDisplayZoneNameBn,
      zoneNameBn: effectiveDisplayZoneNameBn,
      deliveryCategory,
      originZoneId: dealerCanonicalZoneId || '',
      originZoneName: dealerCanonicalZone?.zone_name_bn || dealerPoint.zoneName || dealerPoint.upazila,
      originFullAddress: dealerPoint.address,
      destinationZoneId: customerCanonicalZoneId || '',
      destinationZoneName: customerCanonicalZone?.zone_name_bn || effectiveDisplayZoneNameBn,
      destinationFullAddress: address?.fullServiceAddress || address?.area || '',
      district: zoneInfo.district || customerCanonicalZone?.district_name || 'ঢাকা',
      upazila: zoneInfo.upazila || customerCanonicalZone?.upazila_name || '',
      paurashavaOrUnion: address?.unionName || (zoneInfo.isPaurashava ? 'পৌরসভা এলাকা' : 'ইউনিয়ন / গ্রামীণ এলাকা'),
      isPaurashava: zoneInfo.isPaurashava,
      distanceKm: rawDistance,
      distanceMode: config.distanceRule?.roundingMode || 'round_up',
      effectiveDistanceKm: effectiveDistance,
      totalWeightGrams,
      totalWeightKg,
      totalWeightDisplay,
      weightSlab: 'নির্দিষ্ট নিয়ম (Override)',
      baseDeliveryCharge: fixedCharge,
      extraDistanceCharge: 0,
      weightSurcharge: 0,
      paurashavaSurcharge: 0,
      handlingCharge: 0,
      specialCharge: 0,
      isCustomQuote: false,
      finalDeliveryCharge: fixedCharge,
      rateBreakdown,
      calculatedAt: new Date().toISOString(),
      deliveryMode: resolvedMode,
      deliveryModeLabel: 'স্পেশাল রুল ডেলিভারি',
      appliedRule: ruleOverride.ruleName,
      routeCalculationMethod: distanceCalc.method,
      dealerPoint: {
        id: dealerPoint.id,
        name: dealerPoint.name,
        address: dealerPoint.address,
        district: dealerPoint.district,
        upazila: dealerPoint.upazila,
        zoneId: dealerCanonicalZoneId,
        zoneName: dealerCanonicalZone?.zone_name_bn || dealerPoint.zoneName,
        latitude: validDealerCoords.lat,
        longitude: validDealerCoords.lng
      },
      customerAddress: {
        address: address?.fullServiceAddress || address?.area || 'গ্রাহকের ঠিকানা',
        district: zoneInfo.district || customerCanonicalZone?.district_name || 'ঢাকা',
        upazila: zoneInfo.upazila || customerCanonicalZone?.upazila_name || '',
        zoneId: customerCanonicalZoneId,
        zoneName: customerCanonicalZone?.zone_name_bn || effectiveDisplayZoneNameBn,
        isPaurashava: zoneInfo.isPaurashava,
        latitude: validCustomerCoords.lat,
        longitude: validCustomerCoords.lng
      },
      rateVersion: config.version
    };

    return {
      deliveryCategory,
      baseCharge: fixedCharge,
      weightSurcharge: 0,
      distanceCharge: 0,
      paurashavaSurcharge: 0,
      handlingCharge: 0,
      specialCharge: 0,
      isCustomQuote: false,
      totalDeliveryCharge: fixedCharge,
      totalWeightGrams,
      totalWeightKg,
      totalWeightDisplay,
      isDhaka: zoneInfo.zoneId === 'inside_dhaka',
      zone: zoneInfo.zoneId,
      zoneName: effectiveDisplayZoneName,
      zoneNameBn: effectiveDisplayZoneNameBn,
      isPaurashava: zoneInfo.isPaurashava,
      weightSlabLabel: 'Override',
      distanceKm: rawDistance,
      effectiveDistanceKm: effectiveDistance,
      isOverweight: false,
      extraKg: 0,
      rateBreakdown,
      deliveryMode: resolvedMode,
      deliveryModeLabel: 'স্পেশাল রুল ডেলিভারি',
      appliedRule: ruleOverride.ruleName,
      dealerPoint: { ...dealerPoint, latitude: validDealerCoords.lat, longitude: validDealerCoords.lng },
      deliverySnapshot: snapshot
    };
  }

  // Priority Step 5 & 6: Apply Weight Slab & Distance Rules strictly from Delivery Category
  let baseWeightCharge = 50;
  let weightSurcharge = 0;
  let distanceCharge = 0;
  let paurashavaSurcharge = 0;
  let handlingCharge = 0;
  let specialCharge = 0;
  let isCustomQuote = false;
  let weightSlabLabel = '০–০.৫ কেজি';
  let distanceSlabLabel = '';
  let appliedRule = 'Normal Courier';
  let deliveryModeLabel =
    resolvedMode === 'road_cargo'
      ? 'লোকাল হেভি / পিকআপ ভ্যান (Local Heavy)'
      : resolvedMode === 'motorcycle'
      ? 'রাইডার এক্সপ্রেস (Motorcycle)'
      : 'কুরিয়ার ডেলিভারি (Courier)';
  let isOverweight = false;
  let extraKg = 0;
  let usedLocalHeavyFixedSlab = false;

  // BRANCH 1: WITHIN_ZONE (customerZoneId === dealerZoneId)
  // STRICT RULE: Within-Zone 0-50 KG NEVER uses Out-of-Dhaka Cargo / Road Cargo pricing!
  if (deliveryCategory === 'WITHIN_ZONE' && resolvedMode !== 'air_cargo' && totalWeightKg <= 50) {
    const withinBaseRate =
      zoneOverride?.withinZoneBaseRate ??
      config.withinZonePolicy?.baseCharge ??
      storedZoneRates.withinZoneBaseRate ??
      50;

    if (totalWeightKg > 10 && totalWeightKg <= 50) {
      const localHeavyEnabled =
        withinZoneEnabled &&
        (config.withinZonePolicy?.localHeavyEnabled ?? true) &&
        Boolean(config.localHeavyConfig?.enabled);
      const maxLocalKm = config.localHeavyConfig?.maxDistanceKm || 10;

      if (localHeavyEnabled) {
        usedLocalHeavyFixedSlab = true;
        appliedRule = 'Within-Zone Local Heavy Delivery (10–50 KG Fixed Distance Slab)';
        deliveryModeLabel =
          resolvedMode === 'road_cargo'
            ? 'লোকাল হেভি ডেলিভারি (পিকআপ / কাভার্ড ভ্যান - Within Zone)'
            : 'লোকাল হেভি ডেলিভারি (Within-Zone 10-50 KG)';

        const slabs = config.localHeavyConfig?.slabs || DEFAULT_LOCAL_HEAVY_CONFIG.slabs;
        const clampedDistance = Math.min(effectiveDistance, maxLocalKm);
        let matchedSlab = slabs.find((s) => clampedDistance >= s.minKm && clampedDistance <= s.maxKm);
        if (!matchedSlab) {
          matchedSlab = slabs[slabs.length - 1];
        }

        baseWeightCharge = matchedSlab.charge;
        distanceSlabLabel = matchedSlab.label;
        weightSlabLabel = `১০–৫০ কেজি (${totalWeightDisplay})`;
        weightSurcharge = 0;
        if (effectiveDistance > maxLocalKm) {
          const extraKm = effectiveDistance - maxLocalKm;
          distanceCharge = extraKm * (config.distanceRule?.extraPerKmCharge || 10);
        } else {
          distanceCharge = 0;
        }
        paurashavaSurcharge = 0;
      } else {
        // Local Heavy slabs disabled by admin, still keep Within-Zone pricing (never Out-of-Dhaka Cargo!)
        appliedRule = 'Within-Zone Configured Heavy Delivery (10–50 KG)';
        deliveryModeLabel =
          resolvedMode === 'road_cargo'
            ? 'লোকাল হেভি ভ্যান ডেলিভারি (Within-Zone)'
            : 'লোকাল হেভি ডেলিভারি (Within-Zone)';
        baseWeightCharge = withinBaseRate;
        weightSlabLabel = `১০–৫০ কেজি (${totalWeightDisplay})`;
        weightSurcharge = 0;
        if (config.distanceRule?.enabled && effectiveDistance > config.distanceRule.baseDistanceKm) {
          distanceCharge = (effectiveDistance - config.distanceRule.baseDistanceKm) * (config.distanceRule.extraPerKmCharge || 0);
        }
      }
    } else {
      // WITHIN_ZONE 0–10 KG Local Regular Pricing
      appliedRule = 'Within-Zone Local Regular Pricing (0–10 KG)';
      deliveryModeLabel =
        resolvedMode === 'motorcycle' ? 'লোকাল রাইডার এক্সপ্রেস (Within-Zone)' : 'লোকাল রেগুলার ডেলিভারি (Within-Zone)';

      const courierSlabs = config.courierSlabs || DEFAULT_COURIER_SLABS;
      const matchedSlab = courierSlabs.find((s) => totalWeightKg >= s.minKg && totalWeightKg <= s.maxKg);

      const slabBase = matchedSlab ? matchedSlab.rateInsideDhaka : (zone.weightRates.weight0To500g || 60);
      const slabDiff = Math.max(0, slabBase - (courierSlabs[0]?.rateInsideDhaka || 60));
      baseWeightCharge = withinBaseRate + slabDiff;
      weightSlabLabel = matchedSlab ? `${matchedSlab.label} (লোকাল)` : '০–০.৫ কেজি (লোকাল)';

      // Paurashava / rural & extra distance charges ONLY if explicitly configured
      if (config.paurashavaRule?.enabled && !zoneInfo.isPaurashava) {
        paurashavaSurcharge = config.paurashavaRule.outsidePaurashavaSurcharge || 0;
      }
      if (config.distanceRule?.enabled && effectiveDistance > config.distanceRule.baseDistanceKm) {
        distanceCharge = (effectiveDistance - config.distanceRule.baseDistanceKm) * (config.distanceRule.extraPerKmCharge || 0);
      }
    }
  }
  // BRANCH 2: AIR CARGO
  else if (resolvedMode === 'air_cargo') {
    appliedRule = 'Air Cargo Express Delivery';
    deliveryModeLabel = 'এয়ার কার্গো এক্সপ্রেস (Air Cargo)';
    const ac = config.airCargoConfig || DEFAULT_AIR_CARGO_CONFIG;

    baseWeightCharge = ac.dealerToAirportFee + ac.finalLastMileFee;
    handlingCharge = ac.departureAirportHandlingFee + ac.destinationAirportHandlingFee;
    const freightCost = Math.max(ac.minimumFreightCharge, Math.ceil(totalWeightKg) * ac.airFreightPerKgRate);
    weightSurcharge = freightCost;
    distanceCharge = 0;
    weightSlabLabel = `এয়ার কার্গো ফ্রেইট (${totalWeightDisplay})`;
  }
  // BRANCH 3: HEAVY CARGO (> 50 KG) OR OUT-OF-ZONE 10–50 KG (Road Cargo / Custom Quote)
  else if (
    totalWeightKg > 50 ||
    (deliveryCategory === 'OUT_OF_ZONE' && (totalWeightKg > 10 || resolvedMode === 'road_cargo'))
  ) {
    if (totalWeightKg > 50) {
      appliedRule = `${deliveryCategory === 'WITHIN_ZONE' ? 'Within-Zone' : 'Out-of-Zone'} Heavy Cargo (50+ KG)`;
      deliveryModeLabel = 'রোড কার্গো / কাভার্ড ভ্যান (Heavy Cargo)';
      const tiers = config.cargoTiers || DEFAULT_CARGO_TIERS;
      let matchedTier = tiers.find((t) => totalWeightKg >= t.minKg && totalWeightKg <= t.maxKg);
      if (!matchedTier) matchedTier = tiers[tiers.length - 1];

      baseWeightCharge = matchedTier.baseCharge;
      extraKg = Math.max(0, Math.ceil(totalWeightKg - matchedTier.minKg));
      weightSurcharge = extraKg * matchedTier.perKgCharge;
      distanceCharge = Math.ceil(effectiveDistance) * matchedTier.perKmCharge;
      weightSlabLabel = matchedTier.nameBn;
      isCustomQuote = Boolean(matchedTier.requiresCustomQuote);

      const subtotalCargo = baseWeightCharge + weightSurcharge + distanceCharge;
      if (subtotalCargo < matchedTier.minTotalCharge) {
        baseWeightCharge = matchedTier.minTotalCharge;
        weightSurcharge = 0;
        distanceCharge = 0;
      }
    } else if (
      deliveryCategory === 'OUT_OF_ZONE' &&
      config.outOfZonePolicy?.customQuoteEnabled &&
      config.outOfZonePolicy?.roadCargoEnabled === false
    ) {
      appliedRule = 'Out-of-Zone Custom Freight Quotation (10–50 KG)';
      deliveryModeLabel = 'আউট অব জোন কাস্টম কোটেশন (Custom Quote)';
      resolvedMode = 'road_cargo';
      isCustomQuote = true;
      const rc = config.roadCargoConfig || DEFAULT_ROAD_CARGO_CONFIG;
      baseWeightCharge = rc.minimumCharge;
      weightSlabLabel = `১০–৫০ কেজি কাস্টম কোট (${totalWeightDisplay})`;
    } else {
      appliedRule = 'Out-of-Zone Road Cargo / Covered Van (10–50 KG)';
      deliveryModeLabel = 'রোড কার্গো / কাভার্ড ভ্যান (Out-of-Zone Road Cargo)';
      resolvedMode = 'road_cargo';

      const rc = config.roadCargoConfig || DEFAULT_ROAD_CARGO_CONFIG;
      baseWeightCharge = rc.basePickupFee + rc.lastMileFee;
      handlingCharge = rc.hubHandlingFee + rc.destinationHandlingFee;
      weightSurcharge = Math.ceil(totalWeightKg) * rc.perKgRate;
      distanceCharge = Math.ceil(effectiveDistance) * rc.perKmRate;
      weightSlabLabel = `১০–৫০ কেজি আন্তঃজোন কার্গো (${totalWeightDisplay})`;

      const sumRc = baseWeightCharge + handlingCharge + weightSurcharge + distanceCharge;
      if (sumRc < rc.minimumCharge) {
        baseWeightCharge = rc.minimumCharge;
        handlingCharge = 0;
        weightSurcharge = 0;
        distanceCharge = 0;
      }
    }
  }
  // BRANCH 4: OUT-OF-ZONE REGULAR COURIER (0–10 KG)
  else {
    deliveryModeLabel = 'আউট অব জোন কুরিয়ার (Out-of-Zone Courier)';
    appliedRule = 'Out-of-Zone Regular Courier Weight Slabs (0–10 KG)';

    const courierSlabs = config.courierSlabs || DEFAULT_COURIER_SLABS;
    const matchedSlab = courierSlabs.find((s) => totalWeightKg >= s.minKg && totalWeightKg <= s.maxKg);

    if (outOfZoneEnabled && (zoneOverride?.outOfZoneBaseRate !== undefined || config.outOfZonePolicy?.baseCharge !== undefined)) {
      const configuredOutBase = zoneOverride?.outOfZoneBaseRate ?? config.outOfZonePolicy?.baseCharge ?? 100;
      const slabRate = matchedSlab
        ? zoneInfo.zoneId === 'inside_dhaka'
          ? matchedSlab.rateInsideDhaka
          : zoneInfo.zoneId === 'suburban_dhaka'
          ? matchedSlab.rateSuburban
          : matchedSlab.rateOutsideDhaka
        : 100;
      baseWeightCharge = Math.max(configuredOutBase, slabRate);
      weightSlabLabel = matchedSlab ? matchedSlab.label : '০–০.৫ কেজি (আউট অব জোন)';
    } else if (matchedSlab) {
      weightSlabLabel = matchedSlab.label;
      if (zoneInfo.zoneId === 'inside_dhaka') {
        baseWeightCharge = matchedSlab.rateInsideDhaka;
      } else if (zoneInfo.zoneId === 'suburban_dhaka') {
        baseWeightCharge = matchedSlab.rateSuburban;
      } else {
        baseWeightCharge = matchedSlab.rateOutsideDhaka;
      }
    } else if (totalWeightKg > 10) {
      const topSlab = courierSlabs[courierSlabs.length - 1];
      const baseTop =
        zoneInfo.zoneId === 'inside_dhaka'
          ? topSlab.rateInsideDhaka
          : zoneInfo.zoneId === 'suburban_dhaka'
          ? topSlab.rateSuburban
          : topSlab.rateOutsideDhaka;

      baseWeightCharge = baseTop;
      extraKg = Math.ceil(totalWeightKg - 10);
      weightSurcharge = extraKg * (zone.weightRates.weightAbove2kgPerKg || 25);
      weightSlabLabel = `১০ কেজির উপরে (+${extraKg} কেজি)`;
      isOverweight = true;
    } else {
      baseWeightCharge = zone.weightRates.weight0To500g || 60;
      weightSlabLabel = '০–০.৫ কেজি';
    }

    if (config.paurashavaRule?.enabled && !zoneInfo.isPaurashava) {
      paurashavaSurcharge = config.paurashavaRule.outsidePaurashavaSurcharge || 0;
    }
    if (config.distanceRule?.enabled && effectiveDistance > config.distanceRule.baseDistanceKm) {
      distanceCharge = (effectiveDistance - config.distanceRule.baseDistanceKm) * (config.distanceRule.extraPerKmCharge || 0);
    }
  }

  // Priority Step 6: Authorized Special / Emergency Delivery Charge (Global or Zone Admin override)
  if (zoneOverride?.specialChargeEnabled && (zoneOverride.specialChargeAmount || 0) > 0) {
    specialCharge = Number(zoneOverride.specialChargeAmount || 0);
  } else if (config.specialEmergencyCharge?.enabled && (config.specialEmergencyCharge.amount || 0) > 0) {
    specialCharge = Number(config.specialEmergencyCharge.amount || 0);
  }

  // Priority Step 7: Final Delivery Charge
  let totalDeliveryCharge =
    baseWeightCharge + weightSurcharge + distanceCharge + paurashavaSurcharge + handlingCharge + specialCharge;

  // Product base cost floor ONLY if out-of-zone or higher than within-zone non-slab rule
  if (!usedLocalHeavyFixedSlab && productBaseCost !== undefined && productBaseCost > totalDeliveryCharge) {
    totalDeliveryCharge = productBaseCost;
  }

  // Build Breakdown (Never prints 'ঢাকার বাইরে' on Within-Zone orders)
  const categoryLabelBn = deliveryCategory === 'WITHIN_ZONE' ? 'একই জোন (Within-Zone)' : 'আউট অব জোন (Out-of-Zone)';
  const breakdownParts: string[] = [];
  if (usedLocalHeavyFixedSlab) {
    breakdownParts.push(`${categoryLabelBn} • ${effectiveDisplayZoneNameBn} লোকাল হেভি (${distanceSlabLabel}): ৳${baseWeightCharge}`);
    if (distanceCharge > 0) breakdownParts.push(`অতিরিক্ত দূরত্ব (${effectiveDistance} কিমি): ৳${distanceCharge}`);
  } else {
    breakdownParts.push(`${categoryLabelBn} • ${effectiveDisplayZoneNameBn} (${weightSlabLabel}): ৳${baseWeightCharge}`);
    if (weightSurcharge > 0) breakdownParts.push(`ওজন সারচার্জ: ৳${weightSurcharge}`);
    if (handlingCharge > 0) breakdownParts.push(`হ্যান্ডলিং ফি: ৳${handlingCharge}`);
    if (paurashavaSurcharge > 0) breakdownParts.push(`পৌরসভার বাইরে: ৳${paurashavaSurcharge}`);
    if (distanceCharge > 0) breakdownParts.push(`দূরত্ব (${effectiveDistance} কিমি): ৳${distanceCharge}`);
  }
  if (specialCharge > 0) {
    breakdownParts.push(`${config.specialEmergencyCharge?.labelBn || 'বিশেষ জরুরি চার্জ'}: ৳${specialCharge}`);
  }

  const rateBreakdown = breakdownParts.join(' + ');

  const normalizedDealerPoint: DealerPoint = {
    ...dealerPoint,
    latitude: validDealerCoords.lat,
    longitude: validDealerCoords.lng
  };

  const deliverySnapshot: OrderDeliverySnapshot = {
    deliveryZone: zoneInfo.zoneId,
    deliveryZoneName: effectiveDisplayZoneNameBn,
    zoneNameBn: effectiveDisplayZoneNameBn,
    deliveryCategory,
    originZoneId: dealerCanonicalZoneId || '',
    originZoneName: dealerCanonicalZone?.zone_name_bn || dealerPoint.zoneName || dealerPoint.upazila,
    originFullAddress: dealerPoint.address,
    destinationZoneId: customerCanonicalZoneId || '',
    destinationZoneName: customerCanonicalZone?.zone_name_bn || effectiveDisplayZoneNameBn,
    destinationFullAddress: address?.fullServiceAddress || address?.area || '',
    district: zoneInfo.district || customerCanonicalZone?.district_name || 'ঢাকা',
    upazila: zoneInfo.upazila || customerCanonicalZone?.upazila_name || '',
    paurashavaOrUnion: address?.unionName || (zoneInfo.isPaurashava ? 'পৌরসভা এলাকা' : 'ইউনিয়ন / গ্রামীণ এলাকা'),
    isPaurashava: zoneInfo.isPaurashava,
    distanceKm: rawDistance,
    distanceMode: config.distanceRule?.roundingMode || 'round_up',
    effectiveDistanceKm: effectiveDistance,
    totalWeightGrams,
    totalWeightKg,
    totalWeightDisplay,
    weightSlab: weightSlabLabel,
    distanceSlab: distanceSlabLabel || `${effectiveDistance} কিমি`,
    baseDeliveryCharge: baseWeightCharge,
    extraDistanceCharge: distanceCharge,
    weightSurcharge,
    paurashavaSurcharge,
    handlingCharge,
    specialCharge,
    isCustomQuote,
    finalDeliveryCharge: totalDeliveryCharge,
    rateBreakdown,
    calculatedAt: new Date().toISOString(),
    deliveryMode: resolvedMode,
    deliveryModeLabel,
    appliedRule,
    routeCalculationMethod: distanceCalc.method,
    dealerPoint: {
      id: dealerPoint.id,
      name: dealerPoint.name,
      address: dealerPoint.address,
      district: dealerPoint.district,
      upazila: dealerPoint.upazila,
      zoneId: dealerCanonicalZoneId,
      zoneName: dealerCanonicalZone?.zone_name_bn || dealerPoint.zoneName,
      latitude: validDealerCoords.lat,
      longitude: validDealerCoords.lng
    },
    customerAddress: {
      address: address?.fullServiceAddress || address?.area || 'গ্রাহকের ডেলিভারি ঠিকানা',
      district: zoneInfo.district || customerCanonicalZone?.district_name || 'ঢাকা',
      upazila: zoneInfo.upazila || customerCanonicalZone?.upazila_name || '',
      zoneId: customerCanonicalZoneId,
      zoneName: customerCanonicalZone?.zone_name_bn || effectiveDisplayZoneNameBn,
      isPaurashava: zoneInfo.isPaurashava,
      latitude: validCustomerCoords.lat,
      longitude: validCustomerCoords.lng
    },
    rateVersion: config.version
  };

  return {
    deliveryCategory,
    baseCharge: baseWeightCharge,
    weightSurcharge,
    distanceCharge,
    paurashavaSurcharge,
    handlingCharge,
    specialCharge,
    isCustomQuote,
    totalDeliveryCharge,
    totalWeightGrams,
    totalWeightKg,
    totalWeightDisplay,
    isDhaka: zoneInfo.zoneId === 'inside_dhaka',
    zone: zoneInfo.zoneId,
    zoneName: effectiveDisplayZoneName,
    zoneNameBn: effectiveDisplayZoneNameBn,
    isPaurashava: zoneInfo.isPaurashava,
    weightSlabLabel,
    distanceKm: rawDistance,
    effectiveDistanceKm: effectiveDistance,
    isOverweight,
    extraKg,
    rateBreakdown,
    deliveryMode: resolvedMode,
    deliveryModeLabel,
    appliedRule,
    dealerPoint: normalizedDealerPoint,
    deliverySnapshot
  };
};

export interface CartShipmentSummary {
  deliveryCategory: DeliveryPricingCategory;
  totalDeliveryCharge: number;
  totalDeliveryCost: number;
  totalWeightGrams: number;
  totalWeightKg: number;
  totalWeightDisplay: string;
  isMultiShipment: boolean;
  isInsideDhaka: boolean;
  zone: DeliveryZoneType;
  zoneNameBn: string;
  isPaurashava: boolean;
  deliveryMode: DeliveryMode;
  deliveryModeLabel: string;
  dealerPoint?: DealerPoint;
  deliverySnapshot?: OrderDeliverySnapshot;
  shipments: Array<{
    vendorOrDealerId: string;
    vendorOrDealerName: string;
    dealerPoint?: DealerPoint;
    itemsCount: number;
    weightGrams: number;
    weightDisplay: string;
    deliveryCharge: number;
    breakdown: string;
    deliveryMode: DeliveryMode;
    deliveryCategory: DeliveryPricingCategory;
    snapshot?: OrderDeliverySnapshot;
  }>;
}

export type CartDeliveryItemInput =
  | CartItem
  | {
      product?: Product | null;
      selectedVariant?: ProductVariant | null;
      quantity: number;
      productId?: string;
      unitPrice?: number;
      totalPrice?: number;
    };

/**
 * Calculates total shipment weight and delivery charge for the cart or direct order.
 * Resolves each vendor/dealer's true Zone & DealerPoint and checks Within-Zone vs Out-of-Zone pricing.
 */
export const calculateCartDelivery = (
  cartItems: CartDeliveryItemInput[],
  addressOrDivision?: ServiceAddress | string | null,
  districtOrFallbackProducts?: string | Product[],
  fallbackProductsArg?: Product[],
  distanceKmArg?: number,
  configArg?: SuperAdminDeliveryConfig,
  preferredMode?: DeliveryMode,
  options?: {
    pricingCategoryOverride?: DeliveryPricingCategory;
    specificDealerPoint?: DealerPoint;
  }
): CartShipmentSummary => {
  const config = configArg || getStoredDeliveryConfig();

  let resolvedAddress: ServiceAddress | null = null;
  let fallbackProducts: Product[] | undefined = undefined;

  if (typeof addressOrDivision === 'string') {
    resolvedAddress = {
      id: 'temp-addr',
      userId: 'temp',
      title: 'Delivery Address',
      division: addressOrDivision,
      district: typeof districtOrFallbackProducts === 'string' ? districtOrFallbackProducts : 'ঢাকা',
      upazila: '',
      unionName: '',
      area: '',
      postalCode: '',
      isMandatoryServiceAddress: false,
      createdAt: '',
      updatedAt: ''
    };
    fallbackProducts = fallbackProductsArg;
  } else if (addressOrDivision && typeof addressOrDivision === 'object') {
    resolvedAddress = addressOrDivision;
    fallbackProducts = Array.isArray(districtOrFallbackProducts) ? districtOrFallbackProducts : fallbackProductsArg;
  } else {
    fallbackProducts = Array.isArray(districtOrFallbackProducts) ? districtOrFallbackProducts : fallbackProductsArg;
  }

  const zoneInfo = resolveDeliveryZone(resolvedAddress);
  const customerCanonicalZone = tryResolveZoneFromAddress(resolvedAddress);
  const customerCanonZoneId = customerCanonicalZone?.zone_id || canonicalizeZoneId(resolvedAddress?.zoneId);
  const isInsideDhaka = zoneInfo.zoneId === 'inside_dhaka';
  const primaryDealerPoint = options?.specificDealerPoint || resolveNearestDealerPoint(resolvedAddress, config.dealerPoints);

  if (!cartItems || cartItems.length === 0) {
    const singleResult = calculateCourierShippingCharge(
      250,
      resolvedAddress,
      undefined,
      distanceKmArg,
      config,
      preferredMode,
      primaryDealerPoint,
      undefined,
      options?.pricingCategoryOverride
    );

    return {
      deliveryCategory: singleResult.deliveryCategory,
      totalDeliveryCharge: singleResult.totalDeliveryCharge,
      totalDeliveryCost: singleResult.totalDeliveryCharge,
      totalWeightGrams: 250,
      totalWeightKg: 0.25,
      totalWeightDisplay: '250g',
      isMultiShipment: false,
      isInsideDhaka,
      zone: zoneInfo.zoneId,
      zoneNameBn: singleResult.zoneNameBn,
      isPaurashava: zoneInfo.isPaurashava,
      deliveryMode: singleResult.deliveryMode,
      deliveryModeLabel: singleResult.deliveryModeLabel,
      dealerPoint: singleResult.dealerPoint,
      deliverySnapshot: singleResult.deliverySnapshot,
      shipments: []
    };
  }

  const activeDealerPoints = (config.dealerPoints && config.dealerPoints.length > 0 ? config.dealerPoints : DEFAULT_DEALER_POINTS).filter(
    dp => dp.isActive
  );

  // Group items by resolved zone-matching dealer first (checking multi-zone dealerStocks before primary dealer)
  const vendorGroups: Record<string, { name: string; items: CartDeliveryItemInput[]; dealerPoint?: DealerPoint }> = {};

  for (const item of cartItems) {
    const prod = item.product || fallbackProducts?.find((p) => p.id === item.productId);

    // Check if the product has an active dealer / stock specifically in the customer's canonical zone
    const sameZoneStockDealer = prod && customerCanonZoneId ? getProductZoneDealer(prod, customerCanonZoneId) : undefined;
    const prodPrimaryZoneId = prod
      ? resolveProductPrimaryZoneId(prod) ||
        canonicalizeZoneId(prod.zone_id) ||
        tryResolveZoneFromAddress({ upazila: prod.upazila, district: prod.district })?.zone_id
      : undefined;

    const effectiveZoneId = sameZoneStockDealer?.zoneId || prodPrimaryZoneId;
    const effectiveDealerId = sameZoneStockDealer?.dealerId || prod?.dealer_id || prod?.vendorId || prod?.warehouseId || primaryDealerPoint.id;
    const vendorKey = effectiveZoneId ? `${effectiveDealerId}::${effectiveZoneId}` : effectiveDealerId;
    const vendorName =
      sameZoneStockDealer?.tradeLicenseBusinessName ||
      prod?.dealer_shop_name ||
      prod?.vendorShopName ||
      prod?.warehouseName ||
      primaryDealerPoint.name;

    if (!vendorGroups[vendorKey]) {
      let groupDealerPoint: DealerPoint | undefined = options?.specificDealerPoint;
      if (!groupDealerPoint && prod) {
        groupDealerPoint = activeDealerPoints.find(
          (dp) =>
            dp.dealerId === effectiveDealerId ||
            dp.id === effectiveDealerId ||
            (effectiveZoneId && isSameZone(dp.zoneId, effectiveZoneId))
        );

        // If no DealerPoint exists in config for a valid multi-zone dealer/product, build a clean DealerPoint from metadata
        if (!groupDealerPoint && (sameZoneStockDealer || effectiveZoneId)) {
          const zObj = effectiveZoneId ? getZoneById(effectiveZoneId) : undefined;
          const regDealer = getRegisteredDealers().find((d) => d.dealerId === effectiveDealerId || (effectiveZoneId && isSameZone(d.zoneId, effectiveZoneId)));
          const center = getZoneCenterCoordinates(zObj || effectiveZoneId);
          groupDealerPoint = {
            id: effectiveDealerId,
            name: vendorName,
            tradeLicenseBusinessName: vendorName,
            dealerOwnerName: sameZoneStockDealer?.dealerOwnerName || regDealer?.dealerOwnerName,
            dealerId: effectiveDealerId,
            code: effectiveDealerId,
            contactPerson: sameZoneStockDealer?.dealerOwnerName || regDealer?.dealerOwnerName || 'স্বত্বাধিকারী',
            contactPhone: sameZoneStockDealer?.contactPhone || regDealer?.contactPhone || '',
            address: sameZoneStockDealer?.address || regDealer?.address || zObj?.zone_point_address || '',
            division: sameZoneStockDealer?.division || regDealer?.division || zObj?.division_name || '',
            district: sameZoneStockDealer?.district || regDealer?.district || zObj?.district_name || '',
            upazila: sameZoneStockDealer?.upazila || regDealer?.upazila || zObj?.upazila_name || '',
            zoneId: effectiveZoneId,
            zoneName: zObj?.zone_name_bn || sameZoneStockDealer?.zoneName,
            unionOrArea: sameZoneStockDealer?.upazila || zObj?.upazila_name || '',
            latitude: center.lat,
            longitude: center.lng,
            coverageRadiusKm: 25,
            isActive: true,
            supportedModes: ['motorcycle', 'courier', 'road_cargo']
          };
        }
      }

      vendorGroups[vendorKey] = {
        name: vendorName,
        items: [],
        dealerPoint: groupDealerPoint || primaryDealerPoint
      };
    }
    vendorGroups[vendorKey].items.push(item);
  }

  const groupKeys = Object.keys(vendorGroups);
  const isMultiShipment = groupKeys.length > 1;

  let grandDeliveryCharge = 0;
  let grandTotalWeightGrams = 0;
  let primarySnapshot: OrderDeliverySnapshot | undefined;
  let primaryDealerPointResolved: DealerPoint | undefined;
  let dominantMode: DeliveryMode = 'courier';
  let dominantModeLabel = 'কুরিয়ার ডেলিভারি';
  let dominantZoneNameBn = customerCanonicalZone?.zone_name_bn || zoneInfo.zoneNameBn;
  let dominantCategory: DeliveryPricingCategory = options?.pricingCategoryOverride || 'WITHIN_ZONE';

  const shipments = groupKeys.map((key, idx) => {
    const group = vendorGroups[key];
    let groupWeightGrams = 0;
    let maxBaseCost: number | undefined = undefined;

    for (const item of group.items) {
      const prod = item.product || fallbackProducts?.find((p) => p.id === item.productId);
      const itemWeight = calculateItemTotalWeight(item.selectedVariant, item.quantity, prod);
      groupWeightGrams += itemWeight.totalWeightGrams;

      if (prod?.deliveryCost && (maxBaseCost === undefined || prod.deliveryCost > maxBaseCost)) {
        maxBaseCost = prod.deliveryCost;
      }
    }

    const courierResult = calculateCourierShippingCharge(
      groupWeightGrams,
      resolvedAddress,
      maxBaseCost,
      distanceKmArg,
      config,
      preferredMode,
      group.dealerPoint || primaryDealerPoint,
      undefined,
      options?.pricingCategoryOverride
    );

    grandDeliveryCharge += courierResult.totalDeliveryCharge;
    grandTotalWeightGrams += groupWeightGrams;

    if (idx === 0 || courierResult.deliveryCategory === 'OUT_OF_ZONE') {
      dominantCategory = courierResult.deliveryCategory;
    }

    if (!primarySnapshot) {
      primarySnapshot = courierResult.deliverySnapshot;
      primaryDealerPointResolved = courierResult.dealerPoint;
      dominantMode = courierResult.deliveryMode;
      dominantModeLabel = courierResult.deliveryModeLabel;
      dominantZoneNameBn = courierResult.zoneNameBn;
    }

    return {
      vendorOrDealerId: key,
      vendorOrDealerName: group.name,
      dealerPoint: courierResult.dealerPoint,
      itemsCount: group.items.reduce((acc, curr) => acc + curr.quantity, 0),
      weightGrams: groupWeightGrams,
      weightDisplay: formatWeightDisplay(groupWeightGrams),
      deliveryCharge: courierResult.totalDeliveryCharge,
      breakdown: courierResult.rateBreakdown,
      deliveryMode: courierResult.deliveryMode,
      deliveryCategory: courierResult.deliveryCategory,
      snapshot: courierResult.deliverySnapshot
    };
  });

  if (primarySnapshot && isMultiShipment) {
    primarySnapshot = {
      ...primarySnapshot,
      deliveryCategory: dominantCategory,
      totalWeightGrams: grandTotalWeightGrams,
      totalWeightKg: Number((grandTotalWeightGrams / 1000).toFixed(2)),
      finalDeliveryCharge: grandDeliveryCharge,
      rateBreakdown: `মাল্টি-ডিলার পার্সেল (${shipments.length} টি পার্সেল মোট ৳${grandDeliveryCharge})`
    };
  }

  return {
    deliveryCategory: dominantCategory,
    totalDeliveryCharge: grandDeliveryCharge,
    totalDeliveryCost: grandDeliveryCharge,
    totalWeightGrams: grandTotalWeightGrams,
    totalWeightKg: Number((grandTotalWeightGrams / 1000).toFixed(2)),
    totalWeightDisplay: formatWeightDisplay(grandTotalWeightGrams),
    isMultiShipment,
    isInsideDhaka,
    zone: zoneInfo.zoneId,
    zoneNameBn: dominantCategory === 'WITHIN_ZONE' && customerCanonicalZone ? customerCanonicalZone.zone_name_bn : dominantZoneNameBn,
    isPaurashava: zoneInfo.isPaurashava,
    deliveryMode: dominantMode,
    deliveryModeLabel: dominantModeLabel,
    dealerPoint: primaryDealerPointResolved || primaryDealerPoint,
    deliverySnapshot: primarySnapshot,
    shipments
  };
};
