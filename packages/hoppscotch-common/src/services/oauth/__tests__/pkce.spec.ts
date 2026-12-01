import { afterEach, describe, expect, test, vi } from "vitest"
import { generateCodeVerifier } from "../pkce"

// RFC 7636 section 4.1: 43 to 128 characters from the unreserved set.
const CODE_VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/

describe("generateCodeVerifier", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test("returns a verifier the RFC accepts", () => {
    const verifier = generateCodeVerifier()

    expect(verifier).toMatch(CODE_VERIFIER_PATTERN)
  })

  test("does not build the verifier from Math.random", () => {
    // Seed Math.random so a Math.random-based implementation would hand out the
    // same verifier twice.
    vi.spyOn(Math, "random").mockReturnValue(0.5)

    const first = generateCodeVerifier()
    const second = generateCodeVerifier()

    expect(first).not.toEqual(second)
  })
})
