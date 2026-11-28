import { z } from 'zod';

export const MATERIALS = ['steel', 'chromoly', 'aluminium', 'carbon'] as const;
export const ODS = [63.5, 76.2, 89, 101.6, 114.3] as const;
export const WALLS = [1.65, 2.1, 3.0] as const;
export const JOINTS = [
  'ujoint_1310',
  'ujoint_1330',
  'ujoint_1350',
  'ujoint_1410',
  'ujoint_1480',
  'cv',
  'flex_disc',
  'double_cardan',
] as const;
export const ENDS = ['flange', 'slip_yoke', 'weld_yoke', 'cv_flange'] as const;
export const FLANGE_TYPES = ['round_4', 'round_6', 'flex_3arm', 'lobed_4arm'] as const;
export const SUPPORTS = ['oem_rubber', 'cardanic_pu', 'cardanic_pu95', 'jxb'] as const;
export const POWERS = [500, 750, 1000, 1500, 2000] as const;
export const CONSTRUCTIONS = ['one_piece', 'two_piece', 'three_piece'] as const;
export const POSITIONS = ['rear', 'front'] as const;
export const SLIPS = ['none', 'slip_yoke', 'in_tube_slip', 'cv_plunge'] as const;
export const FINISHES = ['satin_black', 'gloss_black', 'raw_clear', 'carbon_clear'] as const;
export const BALANCING = ['standard', 'high_speed'] as const;
export const USE_CASES = ['street', 'track', 'drag', 'drift', 'offroad'] as const;
export const EXTRAS = ['flex_disc', 'center_support', 'cv_boot_kit', 'hardware_kit', 'safety_loop', 'exchange_core', 'express'] as const;

/** Overall length limits, flange face to flange face. Three-piece shafts start at 1800 mm and may run longer. */
export const LENGTH_MIN_MM = 300;
export const LENGTH_MAX_MM = 2200;
export const LENGTH_MAX_THREE_PIECE_MM = 2600;
export const THREE_PIECE_MIN_MM = 1800;
export const SECTION_MIN_MM = 250;
export const SLIP_TRAVEL_MAX_MM = 80;

export type Material = (typeof MATERIALS)[number];
export type OdMm = (typeof ODS)[number];
export type WallMm = (typeof WALLS)[number];
export type JointType = (typeof JOINTS)[number];
export type EndType = (typeof ENDS)[number];
export type FlangeType = (typeof FLANGE_TYPES)[number];
export type SupportType = (typeof SUPPORTS)[number];
export type PowerHp = (typeof POWERS)[number];
export type Construction = (typeof CONSTRUCTIONS)[number];
export type Position = (typeof POSITIONS)[number];
export type SlipType = (typeof SLIPS)[number];
export type Finish = (typeof FINISHES)[number];
export type Balancing = (typeof BALANCING)[number];
export type UseCase = (typeof USE_CASES)[number];
export type Extra = (typeof EXTRAS)[number];

const literalUnion = <T extends readonly (string | number)[]>(values: T) =>
  z.union(values.map((v) => z.literal(v)) as unknown as [z.ZodLiteral<T[number]>, z.ZodLiteral<T[number]>]);

/** Details of one end fitting. Which fields matter depends on the end type: flange style, slip yoke splines, CV bolt pattern. */
export const endFittingSchema = z.object({
  flange: z.enum(FLANGE_TYPES).optional(),
  splines: z.number().int().min(10).max(48).optional(),
  splineDiaMm: z.number().min(15).max(70).optional(),
  cvBolts: z.number().int().min(4).max(12).optional(),
  cvPcdMm: z.number().min(50).max(200).optional(),
});
export type EndFitting = z.infer<typeof endFittingSchema>;

export const shaftConfigSchema = z.object({
  construction: z.enum(CONSTRUCTIONS),
  lengthMm: z.number().int().min(LENGTH_MIN_MM).max(LENGTH_MAX_THREE_PIECE_MM),
  material: z.enum(MATERIALS),
  odMm: literalUnion(ODS),
  wallMm: literalUnion(WALLS),
  frontJoint: z.enum(JOINTS),
  rearJoint: z.enum(JOINTS),
  frontEnd: z.enum(ENDS),
  rearEnd: z.enum(ENDS),
  centerSupport: z.enum(SUPPORTS).optional(),
  powerHp: literalUnion(POWERS),
  maxRpm: z.number().int().min(3000).max(12000),
  vehicle: z.string().max(120).optional(),
  oe: z.string().max(120).optional(),
  notes: z.string().max(1000).optional(),
  // v2 options: all optional, defaults applied by normalizeShaft()
  position: z.enum(POSITIONS).optional(),
  frontSectionMm: z.number().int().min(100).max(LENGTH_MAX_THREE_PIECE_MM).optional(),
  midSectionMm: z.number().int().min(100).max(LENGTH_MAX_THREE_PIECE_MM).optional(),
  slip: z.enum(SLIPS).optional(),
  slipTravelMm: z.number().int().min(0).max(SLIP_TRAVEL_MAX_MM).optional(),
  centerJoint: z.enum(JOINTS).optional(),
  frontFitting: endFittingSchema.optional(),
  rearFitting: endFittingSchema.optional(),
  centerSupport2: z.enum(SUPPORTS).optional(),
  finish: z.enum(FINISHES).optional(),
  accentSupports: z.boolean().optional(),
  balancing: z.enum(BALANCING).optional(),
  torqueNm: z.number().int().min(100).max(5000).optional(),
  topGearRatio: z.number().min(0.4).max(2).optional(),
  useCase: z.enum(USE_CASES).optional(),
  extras: z.array(z.enum(EXTRAS)).max(EXTRAS.length).optional(),
  vehicleMake: z.string().max(60).optional(),
  vehicleModel: z.string().max(80).optional(),
  vehicleYear: z.string().max(20).optional(),
});

export type ShaftConfig = {
  construction: Construction;
  lengthMm: number;
  material: Material;
  odMm: OdMm;
  wallMm: WallMm;
  frontJoint: JointType;
  rearJoint: JointType;
  frontEnd: EndType;
  rearEnd: EndType;
  centerSupport?: SupportType;
  powerHp: PowerHp;
  maxRpm: number;
  vehicle?: string;
  oe?: string;
  notes?: string;
  /** Rear (main) shaft or front shaft of an AWD car. Default rear. */
  position?: Position;
  /** Multi-piece: length of the front section, flange face to first center joint. Auto-suggested when missing. */
  frontSectionMm?: number;
  /** Three-piece: length of the middle section. Auto-suggested when missing. */
  midSectionMm?: number;
  slip?: SlipType;
  /** Required slip travel in mm (0 to 80). */
  slipTravelMm?: number;
  /** Joint at the center support(s). Defaults to the rear joint. */
  centerJoint?: JointType;
  frontFitting?: EndFitting;
  rearFitting?: EndFitting;
  /** Three-piece: second center support. Defaults to the first. */
  centerSupport2?: SupportType;
  finish?: Finish;
  /** Orange powder coat accent on the center support brackets. */
  accentSupports?: boolean;
  balancing?: Balancing;
  torqueNm?: number;
  /** Gear ratio at max RPM (1.00 direct drive, below 1 overdrive). Shaft rpm = maxRpm / ratio. */
  topGearRatio?: number;
  useCase?: UseCase;
  extras?: Extra[];
  vehicleMake?: string;
  vehicleModel?: string;
  vehicleYear?: string;
};

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'engineering_review',
  'in_production',
  'balancing',
  'shipped',
  'delivered',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const orderStatusSchema = z.enum(ORDER_STATUSES);

export const CURRENCIES = ['EUR', 'PLN'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const SHIPPING_ZONES = ['PL', 'EU', 'WORLD'] as const;
export type ShippingZone = (typeof SHIPPING_ZONES)[number];

/** A cart line: either a catalog product (slug) or a custom shaft (config). Prices sent by the client are ignored. */
export const cartItemSchema = z
  .object({
    slug: z.string().min(1).max(160).optional(),
    config: shaftConfigSchema.optional(),
    qty: z.number().int().min(1).max(20),
    unitPriceEur: z.number().optional(),
    name: z.string().max(200).optional(),
  })
  .refine((v) => Boolean(v.slug) !== Boolean(v.config), { message: 'Item needs exactly one of slug or config' });
export type CartItemInput = z.infer<typeof cartItemSchema>;

export const addressSchema = z.object({
  name: z.string().min(2).max(120),
  company: z.string().max(120).optional(),
  line1: z.string().min(2).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(120),
  postcode: z.string().min(2).max(20),
  country: z.string().min(2).max(60),
  phone: z.string().max(40).optional(),
});

export const PAYMENT_METHODS = ['card', 'blik', 'p24'] as const;

export const orderInputSchema = z.object({
  email: z.string().email().max(200),
  items: z.array(cartItemSchema).min(1).max(30),
  shippingZone: z.enum(SHIPPING_ZONES),
  address: addressSchema,
  currency: z.enum(CURRENCIES).default('EUR'),
  paymentMethod: z.enum(PAYMENT_METHODS),
  notes: z.string().max(1000).optional(),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

export const quoteInputSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(200),
  phone: z.string().max(40).optional(),
  vehicle: z.string().max(160).optional(),
  spec: shaftConfigSchema.partial().optional(),
  message: z.string().min(5).max(2000),
});
export type QuoteInput = z.infer<typeof quoteInputSchema>;

export const registerSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().min(2).max(120),
});
export const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

export const PRODUCT_CATEGORIES = ['driveshaft', 'center_support', 'component', 'service'] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const productImageSchema = z.object({
  src: z.string().min(1).max(400),
  alt: z.string().max(300),
  reference: z.boolean().default(false),
});

export const productSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(160)
    .regex(/^[a-z0-9-]+$/),
  sku: z.string().min(1).max(60),
  name: z.string().min(2).max(200),
  category: z.enum(PRODUCT_CATEGORIES),
  short: z.string().max(300).default(''),
  description_md: z.string().max(8000).default(''),
  price_eur: z.number().min(0).max(100000),
  price_from: z.boolean().default(false),
  pieces: z.number().int().min(1).max(3).nullable().default(null),
  tube_material: z.string().max(40).nullable().default(null),
  tube_od_mm: z.number().nullable().default(null),
  power_rating_hp: z.number().int().nullable().default(null),
  torque_nm: z.number().int().nullable().default(null),
  oe_numbers: z.array(z.string().max(60)).max(40).default([]),
  images: z.array(productImageSchema).max(20).default([]),
  fitments: z.array(z.string().max(160)).max(60).default([]),
  configurable: z.boolean().default(false),
  lead_time_days: z.number().int().min(0).max(365).default(10),
  featured: z.boolean().default(false),
  active: z.boolean().default(true),
  sort: z.number().int().default(100),
});
export type Product = z.infer<typeof productSchema>;

export const garageSchema = z.object({
  label: z.string().min(1).max(120),
  vehicle_slug: z.string().max(160).optional(),
  notes: z.string().max(500).optional(),
});

export type ApiOk<T> = { ok: true; data: T };
export type ApiErr = { ok: false; error: { code: string; message: string } };
export type ApiResponse<T> = ApiOk<T> | ApiErr;
