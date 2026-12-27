import { describe, expect, test } from "vitest"
import { decodeB64StringToArrayBuffer } from "../b64"

const decode = (input) => [
  ...new Uint8Array(decodeB64StringToArrayBuffer(input)),
]

describe("decodeB64StringToArrayBuffer", () => {
  test("decodes content correctly", () => {
    expect(decode("aG9wcHNjb3RjaCBpcyBhd2Vzb21lIQ==")).toEqual([
      ...Buffer.from("hoppscotch is awesome!", "utf-8"),
    ])
  })

  test("does not add trailing zero bytes for padded input", () => {
    // "A" and "AB" need "==" and "=" padding respectively
    expect(decode("QQ==")).toEqual([65])
    expect(decode("QUI=")).toEqual([65, 66])
    expect(decode("SGVsbG8=")).toEqual([...Buffer.from("Hello")])
    expect(decode("SGVsbG8gV29ybGQ=")).toEqual([...Buffer.from("Hello World")])
  })

  test("decodes unpadded and line-wrapped input", () => {
    expect(decode("QUJD")).toEqual([65, 66, 67])
    expect(decode("QQ")).toEqual([65])
    expect(decode("QUI")).toEqual([65, 66])
    expect(decode("SGVs\nbG8=")).toEqual([...Buffer.from("Hello")])
  })

  test("decodes binary data and empty input", () => {
    expect(decode("AAEC/w==")).toEqual([0, 1, 2, 255])
    expect(decode("")).toEqual([])
  })
})
