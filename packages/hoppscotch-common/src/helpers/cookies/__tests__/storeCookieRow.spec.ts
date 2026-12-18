import { describe, expect, it } from "vitest"
import { Cookie } from "@hoppscotch/data"

import { storeCookieRow } from "../storeCookieRow"

const cookie = (name: string, value: string, path = "/"): Cookie => ({
  name,
  value,
  domain: "x.com",
  path,
  httpOnly: false,
  secure: false,
  sameSite: "Lax",
})

// Same normalization as the cookie manager's `cookieKey`.
const key = (c: Cookie) =>
  `${c.name}\u0000${c.path && c.path.length > 0 ? c.path : "/"}`

const names = (entry: Cookie[]) => entry.map((c) => `${c.name}=${c.value}`)

describe("storeCookieRow", () => {
  it("appends a new cookie", () => {
    const entry = [cookie("a", "1")]
    storeCookieRow(entry, cookie("b", "2"), key)
    expect(names(entry)).toEqual(["a=1", "b=2"])
  })

  it("replaces the row with the same key on create", () => {
    const entry = [cookie("a", "1"), cookie("b", "2")]
    storeCookieRow(entry, cookie("a", "9"), key)
    expect(names(entry)).toEqual(["a=9", "b=2"])
  })

  it("treats an empty path as `/`", () => {
    const entry = [cookie("a", "1", "")]
    storeCookieRow(entry, cookie("a", "9", "/"), key)
    expect(names(entry)).toEqual(["a=9"])
  })

  it("an edit renamed onto another row's key removes that row", () => {
    const entry = [cookie("a", "1"), cookie("b", "2"), cookie("c", "3")]
    storeCookieRow(entry, cookie("c", "edited"), key, 0)
    expect(names(entry)).toEqual(["c=edited", "b=2"])
  })

  it("keeps the edited row when the duplicate sits before it", () => {
    const entry = [cookie("a", "1"), cookie("b", "2"), cookie("c", "3")]
    storeCookieRow(entry, cookie("a", "edited"), key, 2)
    expect(names(entry)).toEqual(["b=2", "a=edited"])
  })
})
