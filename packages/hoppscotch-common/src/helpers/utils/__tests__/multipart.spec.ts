import { describe, expect, it } from "vitest"

import { getDefaultRESTRequest } from "../../rest/default"
import { getFinalBodyFromRequest } from "../EffectiveURL"
import { normalizeMultipartFraming } from "../multipart"

describe("normalizeMultipartFraming", () => {
  const type = 'multipart/related; type="text/xml"; boundary="uuid:a+b"'
  const body = "--uuid:a+b\nContent-ID: one\n\nfirst\nsecond\n--uuid:a+b--\n"
  const expected =
    "--uuid:a+b\r\nContent-ID: one\r\n\r\nfirst\nsecond\r\n--uuid:a+b--\r\n"

  it("normalizes delimiters and headers without changing payload lines", () => {
    expect(normalizeMultipartFraming(body, type)).toBe(expected)
    expect(normalizeMultipartFraming(expected, type)).toBe(expected)
  })

  it("handles mixed endings, empty headers and an unterminated final line", () => {
    const input = "--b\r\n\none\n--b\nX: y\r\n\ntwo\n--b--"
    expect(normalizeMultipartFraming(input, "multipart/mixed; boundary=b")).toBe(
      "--b\r\n\r\none\r\n--b\r\nX: y\r\n\r\ntwo\r\n--b--"
    )
  })

  it("ignores boundary prefixes in the payload and stops at the epilogue", () => {
    const input = "--b\n\nx\n--bar\ny\n--b--\na\nb"
    expect(normalizeMultipartFraming(input, "Multipart/Related; BOUNDARY=b")).toBe(
      "--b\r\n\r\nx\n--bar\ny\r\n--b--\r\na\nb"
    )
  })

  it("ignores boundary parameters inside quoted text", () => {
    const quoted = 'multipart/mixed; note="a\\"; boundary=wrong"; boundary="uuid:a+b"'
    expect(normalizeMultipartFraming(body, quoted)).toBe(expected)
  })

  it("preserves payload lines ending in non-ASCII whitespace", () => {
    const input = "--b\n\none\n--b\u00a0\ntwo\n--b--"
    expect(normalizeMultipartFraming(input, "multipart/mixed; boundary=b")).toBe(
      "--b\r\n\r\none\n--b\u00a0\ntwo\r\n--b--"
    )
  })

  it("leaves non-multipart bodies and missing boundaries alone", () => {
    expect(normalizeMultipartFraming(body, "text/plain")).toBe(body)
    expect(normalizeMultipartFraming(body, "multipart/related")).toBe(body)
  })
})

describe("getFinalBodyFromRequest multipart header precedence", () => {
  const raw = "--b\n\none\ntwo\n--b--"
  const normalized = "--b\r\n\r\none\ntwo\r\n--b--"
  const multipart = "multipart/mixed; boundary=b"
  const header = (value: string, active = true) => ({
    key: "Content-Type",
    value,
    active,
    description: "",
  })

  const resolve = (headers: ReturnType<typeof header>[]) =>
    getFinalBodyFromRequest(
      {
        ...getDefaultRESTRequest(),
        method: "POST",
        body: { contentType: "text/plain", body: raw },
        headers,
      },
      []
    )

  it("allows an explicit multipart header to override the body type", () => {
    expect(resolve([header(multipart)])).toBe(normalized)
  })

  it("ignores inactive multipart headers", () => {
    expect(resolve([header(multipart, false)])).toBe(raw)
  })

  it("uses the last active Content-Type in either order", () => {
    const plain = header("text/plain")
    expect(resolve([header(multipart), plain])).toBe(raw)
    expect(resolve([plain, header(multipart)])).toBe(normalized)
  })
})
