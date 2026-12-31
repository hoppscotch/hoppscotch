import { Cookie } from "@hoppscotch/data"

// Cookie field rules shared by the cookie jar (response capture and the
// send path) and the cookie manager editor, so a cookie the editor accepts
// is one the send path will put on the wire.

// RFC 6265 4.1.1 cookie-name is an RFC 7230 `token`, alphanumeric
// plus `!#$%&'*+-.^_` `` ` ``|~. Anything outside that set
// (whitespace, `=`, `;`, control chars, etc.) would either
// corrupt the header or be ambiguous on parse.
export function isCookieNameValid(name: string): boolean {
  return name.length > 0 && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)
}

// RFC 6265 5.4 cookie-value disallows CTL, whitespace, comma,
// semicolon, double-quote, and backslash. A value with any of
// these would corrupt the header on the wire.
export function isCookieValueValid(value: string): boolean {
  return !/[\x00-\x1f\x7f\s,;"\\]/.test(value)
}

// Maps a parsed SameSite attribute onto the `@hoppscotch/data` casing.
// `set-cookie-parser-es` types it as lowercase or a bare boolean but
// returns the attribute as written (`SameSite=LAX` gives "LAX"), hence
// the `string` parameter. An unrecognized or boolean value yields
// undefined so the caller applies its default.
export function normalizeSameSite(
  raw: string | boolean | undefined
): Cookie["sameSite"] | undefined {
  if (typeof raw !== "string") {
    return undefined
  }
  switch (raw.toLowerCase()) {
    case "strict":
      return "Strict"
    case "lax":
      return "Lax"
    case "none":
      return "None"
    default:
      return undefined
  }
}

// The largest time a `Date` can hold (ECMA-262 21.4.1.1).
const MAX_DATE_MS = 8.64e15

// RFC 6265 5.2.2, Max-Age resolved into an expiry. A non-positive age
// resolves one millisecond behind `now` rather than onto it, since
// `pruneExpired` and the read filter both keep an entry while its
// expiry equals the current time. An age past what a `Date` can hold
// is clamped to the latest representable date, as 5.2.2 prescribes,
// instead of producing an Invalid Date that `toISOString` throws on.
export function maxAgeToExpiry(maxAge: number, now: number): Date {
  if (maxAge <= 0) {
    return new Date(now - 1)
  }
  return new Date(Math.min(now + maxAge * 1000, MAX_DATE_MS))
}
