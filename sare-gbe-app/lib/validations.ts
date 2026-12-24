import { z } from "zod";

export const HUBS = ["LOS", "ABV", "PHC", "KAN", "ENU", "QUO", "QOW", "KAD"] as const;
const positive = z.coerce.number().positive().max(10000);

export const rfqSchema = z.object({
  origin: z.enum(HUBS),
  destination: z.enum(HUBS),
  email: z.string().email(),
  phone: z.string().regex(/^\+234\d{10}$/),
  items: z.array(z.object({ pcs: positive.int(), l: positive, w: positive, h: positive, kg: positive })).min(1).max(20),
  pickup: z.literal("on").optional(),
  delivery: z.literal("on").optional(),
  insure: z.literal("on").optional(),
  pickupAddress: z.string().max(200).optional(),
  deliveryAddress: z.string().max(200).optional(),
  value: z.coerce.number().min(0).max(100_000_000).optional(),
}).refine((r) => r.origin !== r.destination
  && (!r.pickup || r.pickupAddress)
  && (!r.delivery || r.deliveryAddress)
  && (!r.insure || r.value));