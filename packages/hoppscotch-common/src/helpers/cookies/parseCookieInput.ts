import { Cookie } from "@hoppscotch/data"
import { parseString as setCookieParse } from "set-cookie-parser-es"

const SAME_SITE: Record<string, Cookie["sameSite"]> = {
  strict: "Strict",
  lax: "Lax",
  none: "None",
}

/**
 * Parses the text typed in the Cookie Manager editor into a cookie.
 *
 * The editor takes a `name=value` pair, optionally followed by
 * Set-Cookie attributes (`; Path=/; Secure; HttpOnly; ...`). Storing the
 * string whole as the value of an auto-named cookie would send
 * `Cookie-0=name=value` on the wire, so the name, value and attributes
 * are split into their own fields.
 *
 * - The Domain attribute is ignored: the cookie stays under the domain
 *   row it was typed into.
 * - With `base` (editing an existing cookie), attributes absent from the
 *   string are kept from `base`, since the editor shows only
 *   `name=value` and an unchanged save must not drop Secure, HttpOnly
 *   or the expiry.
 * - A manual entry gets no `hostOnly`, as before (RFC 6265 5.3 derives
 *   it from a server Set-Cookie with no Domain attribute).
 *
 * Returns null when the string has no `name=` part, so the caller can
 * fall back to an auto-named cookie for a bare value.
 */
export function parseCookieInput(
  raw: string,
  domain: string,
  base?: Cookie,
  now: number = Date.now()
): Cookie | null {
  const trimmed = raw.trim()
  const firstPair = trimmed.split(";", 1)[0]
  if (!firstPair.includes("=")) return null

  // `decodeValues: false` matches the response capture path: a
  // percent-encoded value is stored and re-emitted as written.
  const parsed = setCookieParse(trimmed, { decodeValues: false })
  if (!parsed.name) return null

  let expires = base?.expires
  if (parsed.maxAge !== undefined && Number.isFinite(parsed.maxAge)) {
    expires = new Date(
      now + (parsed.maxAge > 0 ? parsed.maxAge * 1000 : -1)
    ).toISOString()
  } else if (parsed.expires && !Number.isNaN(parsed.expires.getTime())) {
    expires = parsed.expires.toISOString()
  }

  const sameSite =
    typeof parsed.sameSite === "string"
      ? SAME_SITE[parsed.sameSite.toLowerCase()]
      : undefined

  const cookie: Cookie = {
    ...base,
    name: parsed.name,
    value: parsed.value,
    domain,
    path: parsed.path ?? base?.path ?? "/",
    httpOnly: parsed.httpOnly ?? base?.httpOnly ?? false,
    secure: parsed.secure ?? base?.secure ?? false,
    sameSite: sameSite ?? base?.sameSite ?? "Lax",
  }
  delete cookie.maxAge
  if (expires !== undefined) cookie.expires = expires
  else delete cookie.expires
  return cookie
}
