/** Joins class names. Variants are written so that they never set the same property twice. */
export function cn(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}
