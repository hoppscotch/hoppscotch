import { Cookie } from "@hoppscotch/data"

/**
 * Stores `cookie` in a domain row of the cookie manager, at `index` when
 * editing, or over the row with the same key, or appended. Any other row
 * with the same key is removed, so the row just saved is the one that
 * survives: the save merges rows by key and would otherwise keep
 * whichever duplicate comes last in the array.
 *
 * `key` must be the key the save merges rows by, so that a missing or
 * empty path and `/` are the same row.
 */
export function storeCookieRow(
  entry: Cookie[],
  cookie: Cookie,
  key: (c: Cookie) => string,
  index?: number
): void {
  const cookieKey = key(cookie)
  let target = index
  if (target === undefined) {
    const existing = entry.findIndex((c) => key(c) === cookieKey)
    target = existing >= 0 ? existing : entry.length
  }
  entry[target] = cookie
  for (let i = entry.length - 1; i >= 0; i--) {
    if (i !== target && key(entry[i]) === cookieKey) {
      entry.splice(i, 1)
      if (i < target) target--
    }
  }
}
