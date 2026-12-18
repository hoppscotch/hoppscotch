import { Cookie } from "@hoppscotch/data"
import { parseString as setCookieParse } from "set-cookie-parser-es"
import {
  isCookieNameValid,
  isCookieValueValid,
  maxAgeToExpiry,
  normalizeSameSite,
} from "./rules"

export type CookieInputError =
  // Nothing typed.
  | "empty"
  // A name the send path drops (RFC 6265 4.1.1 token).
  | "invalid_name"
  // A value the send path drops (whitespace, `,`, `;`, `"`, `\`, CTL).
  | "invalid_value"
  // `a=1; b=2; Path=/`: several pairs plus attributes, ambiguous.
  | "mixed_pairs"
  // Several pairs typed while editing one cookie.
  | "multiple_cookies"

// Finds the cookie a new `(name, path)` would replace in the domain row.
export type CookieLookup = (name: string, path: string) => Cookie | undefined

export type CookieInput =
  | { kind: "cookies"; cookies: Cookie[] }
  // A value with no `name=` part, the caller names it.
  | { kind: "bare"; value: string }
  | { kind: "error"; error: CookieInputError }

// Set-Cookie attribute names (RFC 6265 5.2, plus the `Partitioned` and
// `Priority` extensions browsers send). Any other `key=value` segment
// after the first pair is another cookie, as in a pasted Cookie header.
const SET_COOKIE_ATTRIBUTES = new Set([
  "expires",
  "max-age",
  "domain",
  "path",
  "secure",
  "httponly",
  "samesite",
  "partitioned",
  "priority",
])

const isAttribute = (segment: string) =>
  SET_COOKIE_ATTRIBUTES.has(segment.split("=", 1)[0].trim().toLowerCase())

/**
 * Parses the text typed in the Cookie Manager editor.
 *
 * Accepted forms:
 * - `name=value`, optionally followed by Set-Cookie attributes
 *   (`; Path=/; Secure; HttpOnly; ...`), gives one cookie. An unknown
 *   flag with no value (`SameParty`) is ignored. An unknown `key=value`
 *   attribute cannot be told apart from another cookie, see below.
 * - `a=1; b=2`, as copied from a Cookie request header, gives one cookie
 *   per pair. So does `sid=abc; Foo=bar`, which has the same shape. Not
 *   accepted when editing a single cookie, nor next to a known attribute
 *   or a valueless flag (`sid=abc; Secure; Foo=bar`), where `Foo=bar`
 *   could be either a cookie or an unknown attribute: that input is
 *   rejected rather than guessed.
 * - A bare value with no `=` gives `kind: "bare"`, for the caller to name.
 *
 * Names and values are checked against the rules the send path applies,
 * so a cookie that would never be sent is reported instead of stored.
 * The Domain attribute is ignored: the cookie stays under the domain row
 * it was typed into. A Path that does not start with `/` falls back to
 * the existing path or `/`, as response capture does (RFC 6265 5.2.4).
 *
 * `base` is either the cookie being edited, or, when creating, a lookup
 * of the row in the same domain that a new `(name, path)` would replace.
 * Either way, attributes absent from the input (Secure, HttpOnly,
 * SameSite, the expiry and `hostOnly`) are kept from that cookie: the
 * editor shows only `name=value`, and a plain `name=value` save must not
 * reset them, which for `hostOnly` would widen a captured host-only
 * cookie to subdomains. A new manual entry gets no `hostOnly`, as before.
 */
export function parseCookieInput(
  raw: string,
  domain: string,
  base?: Cookie | CookieLookup,
  now: number = Date.now()
): CookieInput {
  const editing = typeof base === "object"
  const lookup: CookieLookup = (name, path) =>
    typeof base === "function" ? base(name, path) : base

  const segments = raw
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  if (segments.length === 0) {
    return { kind: "error", error: "empty" }
  }

  if (!segments[0].includes("=")) {
    if (segments.length > 1 || !isCookieValueValid(segments[0])) {
      return { kind: "error", error: "invalid_value" }
    }
    return { kind: "bare", value: segments[0] }
  }

  // The two forms are told apart by their segments after the first:
  // - Cookie request header: every one is a `name=value` pair that is
  //   not a Set-Cookie attribute (`a=1; b=2`).
  // - Set-Cookie: every one is an attribute, known or not. A segment
  //   with no `=` (`Secure`, or an unknown flag such as `SameParty`) can
  //   only be an attribute, since a Cookie header pair always has one.
  // An unknown `key=value` segment has the same shape as a Cookie
  // header pair, so it is classed as one. Pairs together with any
  // attribute or flag are ambiguous and rejected. In the Set-Cookie
  // form, an unknown valueless flag is ignored, as RFC 6265 5.2
  // prescribes, rather than turned into an extra cookie.
  const rest = segments.slice(1)
  const extraPairs = rest.filter((s) => s.includes("=") && !isAttribute(s))

  if (extraPairs.length > 0) {
    if (extraPairs.length !== rest.length) {
      return { kind: "error", error: "mixed_pairs" }
    }
    if (editing) {
      return { kind: "error", error: "multiple_cookies" }
    }
    const cookies: Cookie[] = []
    for (const segment of segments) {
      const eq = segment.indexOf("=")
      const name = segment.slice(0, eq).trim()
      const value = segment.slice(eq + 1).trim()
      const error = validate(name, value)
      if (error) {
        return { kind: "error", error }
      }
      const existing = lookup(name, "/")
      cookies.push(
        existing
          ? { ...existing, name, value, domain }
          : makeCookie(name, value, domain)
      )
    }
    return { kind: "cookies", cookies }
  }

  // `decodeValues: false` matches the response capture path: a
  // percent-encoded value is stored and re-emitted as written.
  const parsed = setCookieParse(segments.join("; "), { decodeValues: false })
  const name = parsed.name ?? ""
  const error = validate(name, parsed.value)
  if (error) {
    return { kind: "error", error }
  }

  const explicitPath =
    parsed.path && parsed.path.startsWith("/") ? parsed.path : undefined
  // Editing keeps the edited cookie's path unless one is typed. Creating
  // looks up the row the new cookie replaces under its final path.
  const prior = lookup(name, explicitPath ?? "/")
  const path = explicitPath ?? (editing ? prior?.path : undefined) ?? "/"

  let expires = prior?.expires
  if (parsed.maxAge !== undefined && Number.isFinite(parsed.maxAge)) {
    expires = maxAgeToExpiry(parsed.maxAge, now).toISOString()
  } else if (parsed.expires && Number.isFinite(parsed.expires.getTime())) {
    expires = parsed.expires.toISOString()
  }

  const cookie: Cookie = {
    ...makeCookie(name, parsed.value, domain),
    ...prior,
    name,
    value: parsed.value,
    domain,
    path,
    httpOnly: parsed.httpOnly ?? prior?.httpOnly ?? false,
    secure: parsed.secure ?? prior?.secure ?? false,
    sameSite: normalizeSameSite(parsed.sameSite) ?? prior?.sameSite ?? "Lax",
  }
  delete cookie.maxAge
  if (expires !== undefined) cookie.expires = expires
  else delete cookie.expires
  return { kind: "cookies", cookies: [cookie] }
}

function validate(name: string, value: string): CookieInputError | null {
  if (!isCookieNameValid(name)) return "invalid_name"
  if (!isCookieValueValid(value)) return "invalid_value"
  return null
}

function makeCookie(name: string, value: string, domain: string): Cookie {
  return {
    name,
    value,
    domain,
    path: "/",
    httpOnly: false,
    secure: false,
    sameSite: "Lax",
  }
}
