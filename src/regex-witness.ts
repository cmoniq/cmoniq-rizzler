/**
 * Bounded concrete witness generator for JavaScript RegExp patterns.
 *
 * Used by `validate-tool-before.ts` to prove non-empty language intersection between two
 * `commandMatches` regexes: every returned witness is verified against `regex.test(witness)`.
 */

/** Hard cap on generated regex witness strings per pattern to avoid combinatorial blow-up. */
export const MAX_REGEX_WITNESSES = 64

function concatLists(left: readonly string[], right: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const a of left) {
    for (const b of right) {
      const joined = `${a}${b}`
      if (seen.has(joined)) continue
      seen.add(joined)
      out.push(joined)
      if (out.length >= MAX_REGEX_WITNESSES) return out
    }
  }
  return out
}

/** Deduplicate string items while capping list length at `MAX_REGEX_WITNESSES`. */
export function dedupeWitnesses(items: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item)) continue
    seen.add(item)
    out.push(item)
    if (out.length >= MAX_REGEX_WITNESSES) break
  }
  return out
}

/**
 * Generate a bounded set of concrete command strings matched by a JavaScript RegExp pattern.
 *
 * Every returned witness is verified against `regex.test(witness)` so zero false witnesses are
 * produced; when a witness of pattern A also satisfies pattern B, `L(A) ∩ L(B)` is non-empty.
 */
export function sampleRegexWitnesses(source: string, regex: RegExp): string[] {
  let pos = 0

  const skipBalancedParen = (): void => {
    let depth = 1
    while (pos < source.length && depth > 0) {
      const ch = source[pos]!
      pos += 1
      if (ch === "\\" && pos < source.length) {
        pos += 1
      } else if (ch === "[") {
        while (pos < source.length) {
          const c = source[pos]!
          pos += 1
          if (c === "\\" && pos < source.length) pos += 1
          else if (c === "]") break
        }
      } else if (ch === "(") {
        depth += 1
      } else if (ch === ")") {
        depth -= 1
      }
    }
  }

  const parseCharClass = (): { readonly samples: string[]; readonly allowsSpace: boolean } => {
    pos += 1
    const negated = source[pos] === "^"
    if (negated) pos += 1
    let raw = ""
    while (pos < source.length) {
      const ch = source[pos]!
      pos += 1
      if (ch === "\\" && pos < source.length) {
        raw += ch + source[pos]!
        pos += 1
      } else if (ch === "]" && raw.length > 0) {
        break
      } else {
        raw += ch
      }
    }
    if (negated) {
      const excludesSpace = raw.includes(" ") || raw.includes("\\s")
      return { samples: excludesSpace ? ["a"] : [" ", "a"], allowsSpace: !excludesSpace }
    }
    if (raw.includes("\\s") || raw.includes(" ") || raw.includes("\\t")) {
      return { samples: [" "], allowsSpace: true }
    }
    if (raw.includes("\\w") || raw.includes("a-z") || raw.includes("A-Z")) return { samples: ["a"], allowsSpace: false }
    if (raw.includes("\\d") || raw.includes("0-9")) return { samples: ["0"], allowsSpace: false }
    const first = raw.startsWith("\\") && raw.length >= 2 ? raw[1]! : raw[0] ?? "a"
    return { samples: [first], allowsSpace: first === " " }
  }

  const parseEscape = (): { readonly samples: string[]; readonly allowsSpace: boolean } => {
    pos += 1
    if (pos >= source.length) return { samples: [""], allowsSpace: false }
    const ch = source[pos]!
    pos += 1
    switch (ch) {
      case "b":
      case "B":
        return { samples: [""], allowsSpace: false }
      case "s":
      case "t":
        return { samples: [" "], allowsSpace: true }
      case "S":
      case "w":
      case "D":
        return { samples: ["a"], allowsSpace: false }
      case "d":
        return { samples: ["0"], allowsSpace: false }
      case "W":
        return { samples: ["-"], allowsSpace: false }
      case "n":
        return { samples: ["\n"], allowsSpace: false }
      case "r":
        return { samples: ["\r"], allowsSpace: false }
      default:
        return { samples: [ch], allowsSpace: ch === " " }
    }
  }

  const parseQuantifier = (atom: readonly string[], allowsSpace: boolean): string[] => {
    if (pos >= source.length) return [...atom]
    const ch = source[pos]!
    if (ch === "?") {
      pos += 1
      if (source[pos] === "?") pos += 1
      return dedupeWitnesses(["", ...atom])
    }
    if (ch === "*") {
      pos += 1
      if (source[pos] === "?") pos += 1
      return dedupeWitnesses(allowsSpace ? ["", " "] : ["", ...atom.slice(0, 1)])
    }
    if (ch === "+") {
      pos += 1
      if (source[pos] === "?") pos += 1
      return dedupeWitnesses(allowsSpace ? [" "] : atom)
    }
    if (ch === "{") {
      const m = /^\{(\d+)(?:,(\d*))?\}\??/.exec(source.slice(pos))
      if (m) {
        pos += m[0].length
        const min = Number(m[1])
        const sample = atom[0] ?? ""
        const repeated = sample.repeat(Math.min(min, 4))
        return min === 0 ? dedupeWitnesses(["", sample]) : [repeated]
      }
    }
    return [...atom]
  }

  const parseSequence = (): string[] => {
    let acc: string[] = [""]
    while (pos < source.length) {
      const ch = source[pos]!
      if (ch === "|" || ch === ")") break
      let atom: string[]
      let allowsSpace = false
      if (ch === "(") {
        pos += 1
        if (source[pos] === "?") {
          const rest = source.slice(pos)
          if (rest.startsWith("?=") || rest.startsWith("?!") || rest.startsWith("?<=") || rest.startsWith("?<!")) {
            skipBalancedParen()
            atom = [""]
          } else if (rest.startsWith("?:")) {
            pos += 2
            atom = parseAlternation()
            if (source[pos] === ")") pos += 1
          } else if (rest.startsWith("?<")) {
            const closeName = source.indexOf(">", pos + 2)
            pos = closeName >= 0 ? closeName + 1 : pos + 2
            atom = parseAlternation()
            if (source[pos] === ")") pos += 1
          } else {
            skipBalancedParen()
            atom = [""]
          }
        } else {
          atom = parseAlternation()
          if (source[pos] === ")") pos += 1
        }
      } else if (ch === "[") {
        const parsed = parseCharClass()
        atom = parsed.samples
        allowsSpace = parsed.allowsSpace
      } else if (ch === "\\") {
        const parsed = parseEscape()
        atom = parsed.samples
        allowsSpace = parsed.allowsSpace
      } else if (ch === "^" || ch === "$") {
        pos += 1
        atom = [""]
      } else if (ch === ".") {
        pos += 1
        atom = [" ", "a"]
        allowsSpace = true
      } else {
        pos += 1
        atom = [ch]
        allowsSpace = ch === " "
      }
      acc = concatLists(acc, parseQuantifier(atom, allowsSpace))
    }
    return acc
  }

  const parseAlternation = (): string[] => {
    const branches: string[] = []
    branches.push(...parseSequence())
    while (pos < source.length && source[pos] === "|") {
      pos += 1
      branches.push(...parseSequence())
    }
    return dedupeWitnesses(branches)
  }

  const verified: string[] = []
  const seen = new Set<string>()
  for (const candidate of parseAlternation()) {
    for (const variant of [candidate.trim(), candidate]) {
      if (variant.length === 0 || seen.has(variant)) continue
      if (regex.test(variant)) {
        seen.add(variant)
        verified.push(variant)
      }
    }
  }
  return verified
}
