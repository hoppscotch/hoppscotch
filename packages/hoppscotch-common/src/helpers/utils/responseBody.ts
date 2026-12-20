const DEFAULT_CHARSET = "utf-8"

/**
 * Extracts the `charset` parameter from a Content-Type header value.
 *
 * Only a parameter named exactly `charset` counts, so
 * `text/plain; x-charset=gbk; charset=utf-8` resolves to `utf-8` and a
 * separator inside a quoted parameter value is ignored. Handles the common
 * forms: `text/html; charset=gbk`, `application/json; charset="GBK"` and
 * `charset='iso-8859-1'`.
 */
export const getCharsetFromContentType = (
  contentType: string | null | undefined
): string | null => {
  if (!contentType) return null

  // Split on the parameter separator, ignoring separators inside a quoted
  // parameter value. A quoted value starts at a double quote that opens a
  // value, and a backslash escapes the next character inside it, so an
  // apostrophe in a bare value such as `title=O'Brien` does not hide the
  // parameters that follow.
  const parameters: string[] = []
  let start = 0
  let inQuotedValue = false

  for (let index = 0; index < contentType.length; index++) {
    const character = contentType[index]

    if (inQuotedValue) {
      if (character === "\\") {
        index++
      } else if (character === '"') {
        inQuotedValue = false
      }
    } else if (character === '"' && opensParameterValue(contentType, index)) {
      inQuotedValue = true
    } else if (character === ";") {
      parameters.push(contentType.slice(start, index))
      start = index + 1
    }
  }

  parameters.push(contentType.slice(start))

  for (const parameter of parameters) {
    const equals = parameter.indexOf("=")
    if (equals === -1) continue
    if (parameter.slice(0, equals).trim().toLowerCase() !== "charset") continue

    const value = parameter.slice(equals + 1).trim()
    const firstCharacter = value[0]
    const charset =
      (firstCharacter === '"' || firstCharacter === "'") &&
      value.endsWith(firstCharacter)
        ? value.slice(1, -1).trim()
        : value

    if (charset) return charset
  }

  return null
}

const opensParameterValue = (header: string, quoteIndex: number): boolean => {
  let previous = quoteIndex - 1
  while (
    previous >= 0 &&
    (header[previous] === " " || header[previous] === "\t")
  ) {
    previous--
  }

  return header[previous] === "="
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
