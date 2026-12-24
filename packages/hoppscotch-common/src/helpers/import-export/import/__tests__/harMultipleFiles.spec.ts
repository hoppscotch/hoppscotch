import * as E from "fp-ts/Either"
import { describe, expect, it } from "vitest"

import { harImporter } from "../har"

const archive = (...paths: string[]) =>
  JSON.stringify({
    log: {
      entries: paths.map((path) => ({
        request: {
          method: "GET",
          url: `https://example.org/${path}`,
          httpVersion: "HTTP/1.1",
          headers: [],
          cookies: [],
          queryString: [],
          headersSize: -1,
          bodySize: 0,
        },
      })),
    },
  })

describe("HAR file selection", () => {
  it("keeps requests in file and entry order, including repeated requests", () => {
    const result = harImporter([
      archive("a", "b"),
      archive(),
      archive("b", "c"),
    ])
    if (E.isLeft(result)) throw new Error(result.left)

    expect(result.right).toHaveLength(1)
    expect(result.right[0].name).toBe("Imported from HAR")
    expect(result.right[0].requests.map((request) => request.name)).toEqual([
      "https://example.org/a",
      "https://example.org/b",
      "https://example.org/b",
      "https://example.org/c",
    ])
  })

  it("rejects an invalid archive anywhere in the selection", () => {
    const valid = archive("a")
    expect(harImporter([valid, "{}"])).toEqual(E.left("INVALID_HAR"))
    expect(harImporter(["{}", valid])).toEqual(E.left("INVALID_HAR"))
  })

  it("does not return a partial collection for malformed JSON", () => {
    expect(harImporter([archive("a"), "{"])).toEqual(
      E.left("SOMETHING_WENT_WRONG")
    )
  })

  it("rejects an empty selection", () => {
    expect(E.isLeft(harImporter([]))).toBe(true)
  })
})
