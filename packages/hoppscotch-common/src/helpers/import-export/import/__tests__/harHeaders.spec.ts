import * as E from "fp-ts/Either"
import { describe, expect, it } from "vitest"

import { harImporter } from "../har"

const importHeaders = (headers: { name: string; value: string }[]) => {
  const har = {
    log: {
      entries: [
        {
          request: {
            method: "GET",
            url: "https://example.com/users",
            httpVersion: "http/2.0",
            cookies: [],
            headers,
            queryString: [],
            headersSize: -1,
            bodySize: 0,
          },
        },
      ],
    },
  }

  const result = harImporter([JSON.stringify(har)])

  if (E.isLeft(result)) throw new Error(result.left)

  return result.right[0].requests[0].headers
}

describe("harImporter - request headers", () => {
  it("skips the HTTP/2 pseudo-headers that browsers include in HAR exports", () => {
    const headers = importHeaders([
      { name: ":authority", value: "example.com" },
      { name: ":method", value: "GET" },
      { name: ":path", value: "/users" },
      { name: ":scheme", value: "https" },
      { name: "accept", value: "application/json" },
    ])

    expect(headers).toEqual([
      {
        active: true,
        key: "accept",
        value: "application/json",
        description: "",
      },
    ])
  })

  it("keeps regular headers unchanged and in order", () => {
    const headers = importHeaders([
      { name: "Referer", value: "https://example.com:8080/" },
      { name: "X-Trace", value: ":authority" },
    ])

    expect(headers.map(({ key, value }) => [key, value])).toEqual([
      ["Referer", "https://example.com:8080/"],
      ["X-Trace", ":authority"],
    ])
  })
})
