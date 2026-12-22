/** Localhost world controls (`/api/dev/world/*`). */

import * as z from "zod/mini";

export const devAdvanceSchema = z.object({ count: z.optional(z.number()) });

export const devEventSchema = z.object({
  kind: z.enum(["acid_dust_front", "acid_monsoon", "orbital_debris_reentry"]),
  phase: z.optional(z.string()),
  duration_min: z.optional(z.number()),
  lat: z.optional(z.number()),
  lon: z.optional(z.number()),
  radius_km: z.optional(z.number()),
});

export const devPacingSchema = z.object({ mode: z.string() });

export type DevAdvance = z.infer<typeof devAdvanceSchema>;
export type DevEvent = z.infer<typeof devEventSchema>;
