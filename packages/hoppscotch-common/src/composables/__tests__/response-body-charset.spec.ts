import { describe, expect, test } from "vitest"
import { getResponseBodyText, useResponseBody } from "../lens-actions"
import jsonLens, { isValidJSONResponse } from "~/helpers/lenses/jsonLens"
import { getSuitableLenses } from "~/helpers/lenses/lenses"
import { getCharsetFromContentType } from "~/helpers/utils/responseBody"

const toArrayBuffer = (bytes: number[]) => new Uint8Array(bytes).buffer

// `{"name":"你好"}` encoded as GBK/GB2312
const GBK_JSON_BYTES = [
  123, 34, 110, 97, 109, 101, 34, 58, 34, 196, 227, 186, 195, 34, 125,
]

describe("getResponseBodyText: response charset decoding", () => {
  test("decodes a GB2312 body using the charset from Content-Type", () => {
    const text = getResponseBodyText(
      toArrayBuffer(GBK_JSON_BYTES),
      "application/json; charset=gb2312"
    )

    expect(text).toBe('{"name":"你好"}')
    expect(() => JSON.parse(text)).not.toThrow()
  })

  test("decodes a GBK body when the charset is quoted and mixed case", () => {
    const text = getResponseBodyText(
      toArrayBuffer(GBK_JSON_BYTES),
      'application/json; charset="GBK"'
    )

    expect(text).toBe('{"name":"你好"}')
  })

  test("decodes an ISO-8859-1 body", () => {
    const text = getResponseBodyText(
      toArrayBuffer([99, 97, 102, 233]),
      "text/plain; charset=iso-8859-1"
    )

    expect(text).toBe("café")
  })

  test("falls back to UTF-8 when the declared charset is unknown", () => {
    const text = getResponseBodyText(
      toArrayBuffer([123, 34, 97, 34, 58, 49, 125]),
      "application/json; charset=x-not-a-real-encoding"
    )

    expect(text).toBe('{"a":1}')
  })

  test("keeps decoding as UTF-8 when no Content-Type is passed", () => {
    const text = getResponseBodyText(
      toArrayBuffer([123, 34, 97, 34, 58, 49, 125])
    )

    expect(text).toBe('{"a":1}')
  })

  test("still strips trailing NUL padding", () => {
    const text = getResponseBodyText(
      toArrayBuffer([123, 34, 97, 34, 58, 49, 125, 0, 0]),
      "application/json; charset=utf-8"
    )

    expect(text).toBe('{"a":1}')
  })

  test("returns string bodies unchanged", () => {
    expect(
      getResponseBodyText('{"a":1}', "application/json; charset=gbk")
    ).toBe('{"a":1}')
  })

  test("useResponseBody passes the response Content-Type to the decoder", () => {
    const { responseBodyText } = useResponseBody({
      type: "success",
      headers: [
        { key: "Content-Type", value: "application/json; charset=gb2312" },
      ],
      body: toArrayBuffer(GBK_JSON_BYTES),
    } as any)

    expect(responseBodyText.value).toBe('{"name":"你好"}')
  })

  test("isValidJSONResponse decodes the body with the declared charset", () => {
    // `{"name":"乗"}` in GBK. Decoded as UTF-8 the trail byte 0x5C becomes a
    // backslash and escapes the closing quote, so the JSON is invalid — only
    // charset-aware decoding makes it parse as valid JSON.
    const gbkJsonWithBackslashTrail = [
      123, 34, 110, 97, 109, 101, 34, 58, 34, 129, 92, 34, 125,
    ]

    expect(
      isValidJSONResponse(
        toArrayBuffer(gbkJsonWithBackslashTrail),
        "application/json; charset=gbk"
      )
    ).toBe(true)
    expect(isValidJSONResponse(toArrayBuffer(gbkJsonWithBackslashTrail))).toBe(
      false
    )
  })

  test("getCharsetFromContentType only matches a parameter named charset", () => {
    expect(
      getCharsetFromContentType("text/plain; x-charset=gbk; charset=utf-8")
    ).toBe("utf-8")
    expect(getCharsetFromContentType("text/plain; x-charset=gbk")).toBeNull()
    expect(
      getCharsetFromContentType(
        'text/plain; boundary="a; charset=gbk"; charset=utf-8'
      )
    ).toBe("utf-8")
    expect(getCharsetFromContentType("text/plain")).toBeNull()
    // An apostrophe in a bare value is not a quoted string.
    expect(
      getCharsetFromContentType("text/plain; title=O'Brien; charset=iso-8859-1")
    ).toBe("iso-8859-1")
    // An escaped quote inside a quoted value does not end it: without the
    // escape honoured, charset=gbk would be read as a top-level parameter.
    expect(
      getCharsetFromContentType(
        'text/plain; note="a \\"; charset=gbk"; charset=utf-8'
      )
    ).toBe("utf-8")
  })

  test("getSuitableLenses offers the JSON lens for a GBK text/plain response", () => {
    const gbkJsonWithBackslashTrail = [
      123, 34, 110, 97, 109, 101, 34, 58, 34, 129, 92, 34, 125,
    ]
    const lenses = getSuitableLenses({
      type: "success",
      headers: [{ key: "Content-Type", value: "text/plain; charset=gbk" }],
      body: toArrayBuffer(gbkJsonWithBackslashTrail),
    } as any)

    expect(lenses).toContain(jsonLens)
  })
})
