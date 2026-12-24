import { z } from "zod";

export const HUBS = ["LOS", "ABV", "PHC", "KAN", "ENU", "QUO", "QOW", "KAD"] as const;

const positiveDimension = z.coerce.number().finite().positive().max(10000);
const positiveWeight = z.coerce.number().finite().positive().max(10000);
const address = z.string().trim().min(5, "Enter a more complete address").max(200);

export const rfqSchema = z.object({
  origin: z.enum(HUBS),
  destination: z.enum(HUBS),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().regex(/^\+234\d{10}$/, "Use +234 followed by 10 digits"),
  items: z.array(z.object({
    pcs: z.coerce.number().int().min(1).max(1000),
    l: positiveDimension,
    w: positiveDimension,
    h: positiveDimension,
    kg: positiveWeight,
  })).min(1).max(20),
  pickup: z.literal("on").optional(),
  delivery: z.literal("on").optional(),
  insure: z.literal("on").optional(),
  pickupAddress: z.string().trim().max(200).optional(),
  deliveryAddress: z.string().trim().max(200).optional(),
  value: z.coerce.number().finite().positive().max(100_000_000).optional(),
}).superRefine((r, ctx) => {
  if (r.origin === r.destination) {
    ctx.addIssue({ code: "custom", path: ["destination"], message: "Origin and destination must differ." });
  }
  if (r.pickup && !address.safeParse(r.pickupAddress).success) {
    ctx.addIssue({ code: "custom", path: ["pickupAddress"], message: "Enter a valid pickup address." });
  }
  if (r.delivery && !address.safeParse(r.deliveryAddress).success) {
    ctx.addIssue({ code: "custom", path: ["deliveryAddress"], message: "Enter a valid delivery address." });
  }
  if (r.insure && (!r.value || r.value <= 0)) {
    ctx.addIssue({ code: "custom", path: ["value"], message: "Enter the value of the goods to insure them." });
  }
});
