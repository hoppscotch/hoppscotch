import { describe, expect, test } from "vitest"
import { stripComments } from "../jsonc"

describe("stripComments", () => {
  test.each([
    "9f3a2b77c0de",
    "U2FsdGVk//X1+abc",
    '"abc"def',
    "true // not JSON\nfalse",
    "",
    " \n ",
  ])("returns non-JSON body %j unchanged", (input) => {
    expect(stripComments(input)).toBe(input)
  })

  test.each([
    ['{"a": 1, /* b */ "c": [2,],} // d', '{"a":1,"c":[2]}'],
    ['"abc" // comment', '"abc"'],
    ['{"key": "value"', '{"key":"value"}'],
    ["<<body>> // comment", "<<body>> "],
  ])("cleans up JSONC body %j", (input, expected) => {
    expect(stripComments(input)).toBe(expected)
  })
})
