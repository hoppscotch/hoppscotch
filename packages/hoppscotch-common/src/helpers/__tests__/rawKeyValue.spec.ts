import { describe, expect, it } from "vitest"
import * as E from "fp-ts/Either"
import {
  parseRawKeyValueEntries,
  parseRawKeyValueEntriesE,
  rawKeyValueEntriesToString,
  RawKeyValueEntry,
} from "@hoppscotch/data"

const roundTrip = (entries: RawKeyValueEntry[]) =>
  parseRawKeyValueEntries(rawKeyValueEntriesToString(entries))

describe("raw key value entries", () => {
  it("keeps values that contain a backslash", () => {
    const entries: RawKeyValueEntry[] = [
      { key: "path", value: "C:\\Users\\", active: true },
      { key: "pattern", value: "^\\d+$", active: false },
      { key: "next", value: "1", active: true },
    ]

    expect(roundTrip(entries)).toEqual(entries)
  })

  it("keeps keys that contain a backslash", () => {
    const entries: RawKeyValueEntry[] = [
      { key: "a\\", value: "plain", active: true },
      { key: "b\\", value: "needs: quotes", active: true },
      { key: "\\", value: "#", active: false },
    ]

    expect(roundTrip(entries)).toEqual(entries)
  })

  it("does not throw on a quoted key with an escaped backslash", () => {
    const result = parseRawKeyValueEntriesE('"\\\\": "x:y"\nz: 1')

    expect(result).toEqual(
      E.right([
        { active: true, key: "\\", value: "x:y" },
        { active: true, key: "z", value: "1" },
      ])
    )
  })

  it("reads a quoted string with an invalid escape as plain text", () => {
    expect(parseRawKeyValueEntries('a: "\\q"')).toEqual([
      { active: true, key: "a", value: '"\\q"' },
    ])
  })
})
