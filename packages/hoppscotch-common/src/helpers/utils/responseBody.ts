const DEFAULT_CHARSET = "utf-8"

/**
 * Extracts the `charset` parameter from a Content-Type header value.
 *
 * Handles the common forms: `text/html; charset=gbk`,
 * `application/json; charset="GBK"` and `charset='iso-8859-1'`.
 */
export const getCharsetFromContentType = (
  contentType: string | null | undefined
): string | null => {
  if (!contentType) return null

  const match = /charset\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\s]+))/i.exec(
    contentType
  )
  const charset = match?.[1] ?? match?.[2] ?? match?.[3]

  return charset?.trim() || null
}

/**
 * Decodes a raw response body using the charset declared in the Content-Type
 * header. Falls back to UTF-8 when no charset is declared or when the runtime
 * does not support the declared label.
 */
export const decodeResponseBody = (
  body: ArrayBuffer,
  contentType?: string | null
): string => {
  const charset = getCharsetFromContentType(contentType)

  if (charset) {
    try {
      return new TextDecoder(charset).decode(body)
    } catch {
      // Unknown/unsupported charset label — fall through to UTF-8
    }
  }

  return new TextDecoder(DEFAULT_CHARSET).decode(body)
}
