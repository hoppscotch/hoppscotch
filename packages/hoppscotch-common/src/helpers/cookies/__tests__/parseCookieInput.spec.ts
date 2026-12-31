import { describe, expect, it } from "vitest"
import { TestContainer } from "dioc/testing"
import { Cookie } from "@hoppscotch/data"

import { CookieLookup, parseCookieInput } from "../parseCookieInput"
import { CookieJarService } from "~/services/cookie-jar.service"

const NOW = Date.UTC(2026, 0, 1)

const single = (
  raw: string,
  domain = "x.com",
  base?: Cookie | CookieLookup,
  now?: number
): Cookie => {
  const result = parseCookieInput(raw, domain, base, now)
  if (result.kind !== "cookies" || result.cookies.length !== 1) {
    throw new Error(`expected one cookie, got ${JSON.stringify(result)}`)
  }
  return result.cookies[0]
}

describe("parseCookieInput", () => {
  it("splits a bare `name=value` pair into name and value", () => {
    expect(single("PHPSESSID=test123", "httpbin.org")).toEqual({
      name: "PHPSESSID",
      value: "test123",
      domain: "httpbin.org",
      path: "/",
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    })
  })

  it("reads Set-Cookie attributes and ignores Domain", () => {
    const c = single(
      "PHPSESSID=test123; Path=/api; Domain=other.org; Secure; HttpOnly; SameSite=Strict",
      "httpbin.org"
    )
    expect(c).toMatchObject({
      name: "PHPSESSID",
      value: "test123",
      domain: "httpbin.org",
      path: "/api",
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
    })
    expect(c.hostOnly).toBeUndefined()
  })

  it("keeps `=` inside the value and does not decode it", () => {
    expect(single("token=a=b%3D")).toMatchObject({
      name: "token",
      value: "a=b%3D",
    })
  })

  it("ignores an unknown flag instead of making it a cookie", () => {
    expect(parseCookieInput("sid=abc; SameParty", "x.com")).toEqual(
      parseCookieInput("sid=abc", "x.com")
    )
    expect(single("sid=abc; SameParty; Secure")).toMatchObject({
      name: "sid",
      value: "abc",
      secure: true,
    })
  })

  it("rejects an unknown `key=value` next to an attribute, as it reads as another cookie", () => {
    expect(parseCookieInput("sid=abc; Secure; Foo=bar", "x.com")).toEqual({
      kind: "error",
      error: "mixed_pairs",
    })
  })

  it("falls back to `/` for a Path that does not start with `/`", () => {
    expect(single("a=1; Path=api").path).toBe("/")
  })

  describe("expiry", () => {
    it("turns Max-Age into an absolute expiry, preferred over Expires", () => {
      const c = single(
        "a=1; Expires=Wed, 01 Jan 2030 00:00:00 GMT; Max-Age=60",
        "x.com",
        undefined,
        NOW
      )
      expect(c.expires).toBe(new Date(NOW + 60_000).toISOString())
      expect(c.maxAge).toBeUndefined()
    })

    it("clamps a Max-Age past the largest Date instead of throwing", () => {
      const c = single("a=1; Max-Age=9000000000000", "x.com", undefined, NOW)
      expect(c.expires).toBe(new Date(8.64e15).toISOString())
    })

    it("reads Expires when there is no Max-Age", () => {
      expect(single("a=1; Expires=Wed, 01 Jan 2030 00:00:00 GMT").expires).toBe(
        "2030-01-01T00:00:00.000Z"
      )
    })
  })

  describe("a pasted Cookie request header", () => {
    it("gives one cookie per pair", () => {
      const result = parseCookieInput("a=1; b=2", "x.com")
      expect(result.kind).toBe("cookies")
      expect(
        result.kind === "cookies" &&
          result.cookies.map((c) => [c.name, c.value, c.path])
      ).toEqual([
        ["a", "1", "/"],
        ["b", "2", "/"],
      ])
    })

    it("includes an unknown `key=value`, which has the same shape", () => {
      const result = parseCookieInput("sid=abc; Foo=bar", "x.com")
      expect(
        result.kind === "cookies" && result.cookies.map((c) => c.name)
      ).toEqual(["sid", "Foo"])
    })

    it("is rejected mixed with an unknown flag", () => {
      expect(parseCookieInput("a=1; b=2; SameParty", "x.com")).toEqual({
        kind: "error",
        error: "mixed_pairs",
      })
    })

    it("is rejected mixed with attributes", () => {
      expect(parseCookieInput("a=1; b=2; Path=/", "x.com")).toEqual({
        kind: "error",
        error: "mixed_pairs",
      })
    })
  })

  describe("rejects what the send path would drop", () => {
    it.each([
      ['token="abc"', "invalid_value"],
      ["a=has space", "invalid_value"],
      ["a=x,y", "invalid_value"],
      ["my name=1", "invalid_name"],
      ["=value", "invalid_name"],
      ["a=1; my b=2", "invalid_name"],
      ["two words", "invalid_value"],
      ["   ", "empty"],
    ])("%s", (raw, error) => {
      expect(parseCookieInput(raw, "x.com")).toEqual({ kind: "error", error })
    })
  })

  it("returns a bare value for the caller to name", () => {
    expect(parseCookieInput("justavalue", "x.com")).toEqual({
      kind: "bare",
      value: "justavalue",
    })
  })

  describe("editing an existing cookie", () => {
    const base: Cookie = {
      name: "sid",
      value: "abc",
      domain: "example.com",
      path: "/app",
      httpOnly: true,
      secure: true,
      sameSite: "None",
      expires: "2030-01-01T00:00:00.000Z",
      hostOnly: true,
    }

    it("an unchanged save of the prefilled `name=value` keeps the cookie as is", () => {
      expect(single("sid=abc", "example.com", base)).toEqual(base)
    })

    it("a new value keeps the attributes the editor does not show", () => {
      expect(single("sid=xyz", "example.com", base)).toEqual({
        ...base,
        value: "xyz",
      })
    })

    it("attributes typed in the editor override the existing ones", () => {
      expect(
        single("sid=abc; Path=/; SameSite=Lax", "example.com", base)
      ).toMatchObject({ path: "/", sameSite: "Lax", secure: true })
    })

    it("an invalid Path keeps the existing one", () => {
      expect(single("sid=abc; Path=api", "example.com", base).path).toBe("/app")
    })

    it("several pairs are rejected", () => {
      expect(parseCookieInput("sid=abc; b=2", "example.com", base)).toEqual({
        kind: "error",
        error: "multiple_cookies",
      })
    })
  })

  describe("creating over an existing row", () => {
    const captured: Cookie = {
      name: "sid",
      value: "abc",
      domain: "example.com",
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      expires: "2030-01-01T00:00:00.000Z",
      hostOnly: true,
    }
    const lookup = (name: string, path: string) =>
      name === captured.name && path === captured.path ? captured : undefined

    it("keeps the attributes and host-only flag the input does not set", () => {
      expect(single("sid=xyz", "example.com", lookup)).toEqual({
        ...captured,
        value: "xyz",
      })
    })

    it("attributes typed in the input override the existing ones", () => {
      expect(
        single("sid=xyz; SameSite=Lax", "example.com", lookup)
      ).toMatchObject({ sameSite: "Lax", secure: true, hostOnly: true })
    })

    it("a cookie under another path is a new row with default attributes", () => {
      const c = single("sid=xyz; Path=/api", "example.com", lookup)
      expect(c).toMatchObject({ path: "/api", secure: false, httpOnly: false })
      expect(c.hostOnly).toBeUndefined()
      expect(c.expires).toBeUndefined()
    })

    it("applies to each pair of a pasted Cookie header", () => {
      const result = parseCookieInput("sid=xyz; other=1", "example.com", lookup)
      expect(result).toEqual({
        kind: "cookies",
        cookies: [
          { ...captured, value: "xyz" },
          {
            name: "other",
            value: "1",
            domain: "example.com",
            path: "/",
            httpOnly: false,
            secure: false,
            sameSite: "Lax",
          },
        ],
      })
    })
  })

  it("the stored cookie serializes to the header the user typed", async () => {
    const container = new TestContainer()
    const service = container.bind(CookieJarService)
    await service.whenReady()

    await service.upsertCookies([
      single(
        "PHPSESSID=test123; Path=/; Domain=httpbin.org; Secure; HttpOnly",
        "httpbin.org"
      ),
    ])

    const req: { url: string; headers?: Record<string, string> } = {
      url: "https://httpbin.org/headers",
    }
    await service.applyCookiesToRequest(req)
    expect(req.headers?.Cookie).toBe("PHPSESSID=test123")
  })
})
