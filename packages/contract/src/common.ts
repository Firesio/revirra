import * as z from "zod/mini";

// Compiling parsers needs `eval`, which a page's content security policy refuses; interpreted
// they are fast enough (a live change parses in about 0.1 ms).
z.config({ jitless: true });

/** Readers of a shape may not change it; the schema itself hands out plain objects. */
export type DeepReadonly<T> = T extends readonly (infer U)[]
  ? readonly DeepReadonly<U>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

/**
 * A name from a list a newer server may extend. Any string passes, so a page that was opened
 * before the deployment keeps working; the type says which names this build knows.
 */
export const openName = <T extends string>() => z.custom<T>((value) => typeof value === "string");

export const latLon = z.object({ lat: z.number(), lon: z.number() });
