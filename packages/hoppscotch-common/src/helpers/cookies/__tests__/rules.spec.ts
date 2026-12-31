import { describe, expect, it } from "vitest"

import { maxAgeToExpiry, normalizeSameSite } from "../rules"

const NOW = Date.UTC(2026, 0, 1)

describe("maxAgeToExpiry", () => {
  it("adds a positive age to now", () => {
    expect(maxAgeToExpiry(60, NOW).getTime()).toBe(NOW + 60_000)
  })

  it("resolves a non-positive age one millisecond before now", () => {
    expect(maxAgeToExpiry(0, NOW).getTime()).toBe(NOW - 1)
    expect(maxAgeToExpiry(-5, NOW).getTime()).toBe(NOW - 1)
  })

  it("clamps an age past the largest Date to that date", () => {
    const d = maxAgeToExpiry(9e12, NOW)
    expect(d.getTime()).toBe(8.64e15)
    expect(() => d.toISOString()).not.toThrow()
  })
})

describe("normalizeSameSite", () => {
  it("maps any casing onto the stored casing", () => {
    expect(normalizeSameSite("strict")).toBe("Strict")
    expect(normalizeSameSite("LAX")).toBe("Lax")
    expect(normalizeSameSite("None")).toBe("None")
  })

  it("yields undefined for a boolean or unknown value", () => {
    expect(normalizeSameSite(true)).toBeUndefined()
    expect(normalizeSameSite("bogus")).toBeUndefined()
  })
})
