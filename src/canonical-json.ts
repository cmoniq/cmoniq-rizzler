/**
 * The JSON of a value in one shape: the keys of every object in the same order.
 *
 * The hash of the inputs of a compilation must not depend on the order the keys were written
 * in, so the JSON of a value is written with the keys of every object sorted.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null"
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`
  }
  if (typeof value === "number" && !Number.isFinite(value)) return "null"
  return JSON.stringify(value) ?? "null"
}
