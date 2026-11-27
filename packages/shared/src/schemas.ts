import { z } from 'zod';

export const MATERIALS = ['steel', 'chromoly', 'aluminium', 'carbon'] as const;
export const ODS = [63.5, 76.2, 89, 101.6] as const;
export const WALLS = [1.65, 2.1, 3.0] as const;
export const JOINTS = ['ujoint_1310', 'ujoint_1350', 'ujoint_1410', 'cv', 'flex_disc'] as const;
export const ENDS = ['flange', 'slip_yoke', 'weld_yoke'] as const;
export const SUPPORTS = ['oem_rubber', 'cardanic_pu', 'jxb'] as const;
export const POWERS = [500, 750, 1000, 1500] as const;
export const CONSTRUCTIONS = ['one_piece', 'two_piece'] as const;

export type Material = (typeof MATERIALS)[number];
export type OdMm = (typeof ODS)[number];
export type WallMm = (typeof WALLS)[number];
export type JointType = (typeof JOINTS)[number];
export type EndType = (typeof ENDS)[number];
export type SupportType = (typeof SUPPORTS)[number];
export type PowerHp = (typeof POWERS)[number];
export type Construction = (typeof CONSTRUCTIONS)[number];

const literalUnion = <T extends readonly (string | number)[]>(values: T) =>
  z.union(values.map((v) => z.literal(v)) as unknown as [z.ZodLiteral<T[number]>, z.ZodLiteral<T[number]>]);

export const shaftConfigSchema = z.object({
  construction: z.enum(CONSTRUCTIONS),
  lengthMm: z.number().int().min(300).max(2200),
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
