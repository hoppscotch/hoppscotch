import { describe, expect, it } from "vitest"
import { TestContainer } from "dioc/testing"
import { Cookie } from "@hoppscotch/data"

import { parseCookieInput } from "../parseCookieInput"
import { CookieJarService } from "~/services/cookie-jar.service"

const NOW = Date.UTC(2026, 0, 1)

describe("parseCookieInput", () => {
  it("splits a bare `name=value` pair into name and value", () => {
    expect(parseCookieInput("PHPSESSID=test123", "httpbin.org")).toEqual({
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
    const c = parseCookieInput(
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
    expect(c?.hostOnly).toBeUndefined()
  })

  it("keeps `=` inside the value and does not decode it", () => {
    expect(parseCookieInput("token=a=b%3D", "x.com")).toMatchObject({
      name: "token",
      value: "a=b%3D",
    })
  })

  it("turns Max-Age into an absolute expiry, preferred over Expires", () => {
    const c = parseCookieInput(
      "a=1; Expires=Wed, 01 Jan 2030 00:00:00 GMT; Max-Age=60",
      "x.com",
      undefined,
      NOW
    )
    expect(c?.expires).toBe(new Date(NOW + 60_000).toISOString())
    expect(c?.maxAge).toBeUndefined()
  })

  it("reads Expires when there is no Max-Age", () => {
    const c = parseCookieInput(
      "a=1; Expires=Wed, 01 Jan 2030 00:00:00 GMT",
      "x.com"
    )
    expect(c?.expires).toBe("2030-01-01T00:00:00.000Z")
  })

  it("returns null without a `name=` part", () => {
    expect(parseCookieInput("justavalue", "x.com")).toBeNull()
    expect(parseCookieInput("=value", "x.com")).toBeNull()
    expect(parseCookieInput("   ", "x.com")).toBeNull()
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
      expect(parseCookieInput("sid=abc", "example.com", base)).toEqual(base)
    })

    it("a new value keeps the attributes the editor does not show", () => {
      expect(parseCookieInput("sid=xyz", "example.com", base)).toEqual({
        ...base,
        value: "xyz",
      })
    })

    it("attributes typed in the editor override the existing ones", () => {
      expect(
        parseCookieInput("sid=abc; Path=/; SameSite=Lax", "example.com", base)
      ).toMatchObject({ path: "/", sameSite: "Lax", secure: true })
    })
  })

  it("the stored cookie serializes to the header the user typed", async () => {
    const container = new TestContainer()
    const service = container.bind(CookieJarService)
    await service.whenReady()

    const c = parseCookieInput(
      "PHPSESSID=test123; Path=/; Domain=httpbin.org; Secure; HttpOnly",
      "httpbin.org"
    )!
    await service.upsertCookies([c])

    const req: { url: string; headers?: Record<string, string> } = {
      url: "https://httpbin.org/headers",
    }
    await service.applyCookiesToRequest(req)
    expect(req.headers?.Cookie).toBe("PHPSESSID=test123")
  })
})
