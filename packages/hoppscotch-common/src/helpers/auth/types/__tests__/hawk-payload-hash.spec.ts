import { describe, test, expect } from "vitest"
import { calculateHawkHeader } from "@hoppscotch/data"

// Regression tests against the real calculateHawkHeader (hawk.spec.ts mocks
// it). Expected values are computed from the Hawk spec's normalized strings
// with a fixed timestamp/nonce/key.
describe("calculateHawkHeader spec compliance", () => {
  const base = {
    id: "dh37fgj492je",
    key: "werxhqb98rpaxn39848xrunpaw3489ruxnpa98w4rxn",
    algorithm: "sha256" as const,
    timestamp: 1353832234,
    nonce: "abcdef",
  }

  test("hashes the exact payload bytes, not a re-stringified JSON body", async () => {
    const header = await calculateHawkHeader({
      ...base,
      method: "POST",
      url: "https://example.com/submit",
      includePayloadHash: true,
      payload: '{\n  "name": "alice",\n  "age": 30\n}',
      contentType: "application/json",
    })

    expect(header).toContain(
      'hash="5IKUwwr4OFQDWKUybXqJ8zx5yFCjBPm0ZaMjDonxOFs="'
    )
    expect(header).toContain(
      'mac="cgXToz5iPrjQip2O8czN8k6VFzMSg4tedQ6jcEnpOVc="'
    )
  })

  test("includes app and dlg in the MAC normalized string", async () => {
    const header = await calculateHawkHeader({
      ...base,
      method: "GET",
      url: "https://example.com:8000/resource/1?b=1&a=2",
      ext: "some-ext",
      app: "my-app-id",
      dlg: "my-dlg-id",
      includePayloadHash: false,
    })

    expect(header).toContain(
      'mac="eVWDDxJv99B8Op01SkAqtRrghBj2m8E4tE4weBw+gOA="'
    )
  })

  test("hashes an explicitly supplied empty-string payload", async () => {
    const header = await calculateHawkHeader({
      ...base,
      method: "POST",
      url: "https://example.com/submit",
      includePayloadHash: true,
      payload: "",
      contentType: "text/plain",
    })

    // Same value Mozilla's hawk reference client produces for payload: ''
    expect(header).toContain(
      'hash="q/t+NNAkQZNlq/aAD6PlexImwQTxwgT2MahfTa9XRLA="'
    )
  })

  test("omits the hash when no payload is supplied", async () => {
    const header = await calculateHawkHeader({
      ...base,
      method: "POST",
      url: "https://example.com/submit",
      includePayloadHash: true,
      contentType: "text/plain",
    })

    expect(header).not.toContain("hash=")
  })
})
