import { HoppRESTRequest, getDefaultRESTRequest } from "@hoppscotch/data"
import * as O from "fp-ts/Option"
import { describe, expect, test } from "vitest"
import { buildHarRequest } from "../har"
import { generateCode } from "../index"

const makeMultipartRequest = (
  body: Extract<
    HoppRESTRequest["body"],
    { contentType: "multipart/form-data" }
  >["body"]
): HoppRESTRequest => ({
  ...getDefaultRESTRequest(),
  method: "POST",
  endpoint: "https://httpbin.org/post",
  headers: [
    {
      key: "content-type",
      value: "multipart/form-data",
      active: true,
      description: "",
    },
  ],
  body: {
    contentType: "multipart/form-data",
    body,
  },
})

describe("buildHarRequest multipart/form-data", () => {
  test("skips disabled text, typed, and file entries and empty keys", () => {
    const activeFile = new File(["ok"], "ok.txt", { type: "text/plain" })
    const disabledFile = new File(["no"], "no.txt", { type: "text/plain" })

    const req = makeMultipartRequest([
      { key: "name", value: "saud", isFile: false, active: true },
      { key: "coupon", value: "OFF50", isFile: false, active: false },
      {
        key: "meta",
        value: '{"a":1}',
        isFile: false,
        active: false,
        contentType: "application/json",
      },
      { key: "avatar", value: [disabledFile], isFile: true, active: false },
      { key: "notes", value: [activeFile], isFile: true, active: true },
      { key: "", value: "blank", isFile: false, active: true },
    ])

    const har = buildHarRequest(req)

    expect(har.postData.params).toEqual([
      { name: "name", value: "saud", contentType: undefined },
      { name: "notes", fileName: "notes", contentType: "text/plain" },
    ])
  })

  test("returns an empty params list when every entry is disabled", () => {
    const req = makeMultipartRequest([
      { key: "coupon", value: "OFF50", isFile: false, active: false },
    ])

    expect(buildHarRequest(req).postData).toEqual({
      mimeType: "multipart/form-data",
      params: [],
    })
  })

  test("omits disabled multipart fields from generated cURL and Python Requests snippets", () => {
    const req = makeMultipartRequest([
      { key: "name", value: "saud", isFile: false, active: true },
      { key: "coupon", value: "OFF50", isFile: false, active: false },
    ])

    const curl = generateCode("shell-curl", req)
    expect(O.isSome(curl)).toBe(true)
    if (O.isSome(curl)) {
      expect(curl.value).toContain("name=saud")
      expect(curl.value).not.toContain("coupon")
      expect(curl.value).not.toContain("OFF50")
    }

    const python = generateCode("python-requests", req)
    expect(O.isSome(python)).toBe(true)
    if (O.isSome(python)) {
      expect(python.value).toContain("name")
      expect(python.value).not.toContain("coupon")
      expect(python.value).not.toContain("OFF50")
    }
  })
})
