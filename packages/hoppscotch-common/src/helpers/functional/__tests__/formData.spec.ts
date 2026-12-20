import { FormDataKeyValue, normalizeFormDataEntry } from "@hoppscotch/data"
import { describe, expect, it } from "vitest"
import { resolvesEnvsInBody } from "~/helpers/utils/EffectiveURL"

describe("multipart/form-data entry normalization", () => {
  it("omits contentType when undefined or empty on text and file entries", () => {
    const textWithUndefined = normalizeFormDataEntry({
      key: "test",
      value: "dummy",
      active: true,
      isFile: false,
      contentType: undefined,
    })

    expect(textWithUndefined).toEqual({
      key: "test",
      value: "dummy",
      active: true,
      isFile: false,
    })
    expect("contentType" in textWithUndefined).toBe(false)

    const clearedContentType = normalizeFormDataEntry({
      key: "test",
      value: "dummy",
      active: true,
      isFile: false,
      contentType: "",
    })

    expect("contentType" in clearedContentType).toBe(false)

    const fileWithUndefined = normalizeFormDataEntry({
      key: "upload",
      value: [],
      active: true,
      isFile: true,
      contentType: undefined,
    })

    expect("contentType" in fileWithUndefined).toBe(false)
  })

  it("preserves explicit non-empty contentType", () => {
    const entry = normalizeFormDataEntry({
      key: "payload",
      value: '{"ok":true}',
      active: true,
      isFile: false,
      contentType: "application/json",
    })

    expect(entry.contentType).toBe("application/json")
  })

  it("strips explicit undefined contentType when parsing FormDataKeyValue", () => {
    const parsedFromUndefined = FormDataKeyValue.parse({
      key: "test",
      value: "1",
      active: true,
      isFile: false,
      contentType: undefined,
    })

    expect("contentType" in parsedFromUndefined).toBe(false)

    const parsedFromEmptyString = FormDataKeyValue.parse({
      key: "test",
      value: "1",
      active: true,
      isFile: false,
      contentType: "",
    })

    expect("contentType" in parsedFromEmptyString).toBe(false)

    const parsedFromInvalidCatch = FormDataKeyValue.parse({
      key: "test",
      value: "1",
      active: true,
      isFile: false,
      contentType: 123,
    })

    expect("contentType" in parsedFromInvalidCatch).toBe(false)

    const parsedWithExplicitType = FormDataKeyValue.parse({
      key: "payload",
      value: "{}",
      active: true,
      isFile: false,
      contentType: "application/json",
    })

    expect(parsedWithExplicitType.contentType).toBe("application/json")
  })

  it("omits undefined contentType in resolvesEnvsInBody while preserving explicit types", () => {
    const resolved = resolvesEnvsInBody(
      {
        contentType: "multipart/form-data",
        body: [
          {
            key: "field",
            value: "val",
            active: true,
            isFile: false,
            contentType: undefined,
          },
          {
            key: "empty",
            value: "val",
            active: true,
            isFile: false,
            contentType: "",
          },
          {
            key: "json",
            value: "{}",
            active: true,
            isFile: false,
            contentType: "application/json",
          },
        ],
      },
      {
        id: "env",
        v: 2,
        name: "env",
        variables: [],
      }
    )

    expect(resolved.contentType).toBe("multipart/form-data")
    if (resolved.contentType === "multipart/form-data") {
      expect("contentType" in resolved.body[0]).toBe(false)
      expect("contentType" in resolved.body[1]).toBe(false)
      expect(resolved.body[2].contentType).toBe("application/json")
    }
  })
})
