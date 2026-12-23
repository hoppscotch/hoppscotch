import { describe, expect, test } from "vitest"

import { tupleToRecord, tupleWithSameKeysToRecord } from "../record"

describe("tupleToRecord", () => {
  test("keeps the last value for a duplicate key", () => {
    expect(
      tupleToRecord([
        ["name", "first"],
        ["name", "second"],
      ])
    ).toEqual({ name: "second" })
  })

  test("stores keys that shadow Object.prototype members", () => {
    const result = tupleToRecord([
      ["toString", "a"],
      ["constructor", "b"],
    ])

    expect(result["toString"]).toBe("a")
    expect(result["constructor"]).toBe("b")
  })

  test("stores a __proto__ key as data", () => {
    const result = tupleToRecord([["__proto__", "a"]])

    expect(Object.prototype.hasOwnProperty.call(result, "__proto__")).toBe(
      true
    )
    expect(result["__proto__"]).toBe("a")
    expect(Object.keys(result)).toEqual(["__proto__"])
  })
})

describe("tupleWithSameKeysToRecord", () => {
  test("groups every value for a duplicate key", () => {
    expect(
      tupleWithSameKeysToRecord([
        ["name", "first"],
        ["name", "second"],
      ])
    ).toEqual({ name: ["first", "second"] })
  })

  test("stores keys that shadow Object.prototype members", () => {
    const result = tupleWithSameKeysToRecord([
      ["toString", "a"],
      ["toString", "b"],
      ["constructor", "c"],
      ["hasOwnProperty", "d"],
    ])

    expect(result["toString"]).toEqual(["a", "b"])
    expect(result["constructor"]).toEqual(["c"])
    expect(result["hasOwnProperty"]).toEqual(["d"])
  })

  test("stores a __proto__ key as data", () => {
    const result = tupleWithSameKeysToRecord([
      ["__proto__", "a"],
      ["__proto__", "b"],
    ])

    expect(Object.prototype.hasOwnProperty.call(result, "__proto__")).toBe(
      true
    )
    expect(result["__proto__"]).toEqual(["a", "b"])
    expect(Object.keys(result)).toEqual(["__proto__"])
  })
})
