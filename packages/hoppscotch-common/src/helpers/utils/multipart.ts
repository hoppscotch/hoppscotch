// Only MIME framing needs CRLF. Rewriting the entire body would also
// change embedded text and signed payloads.
export function normalizeMultipartFraming(
  body: string,
  contentType: string
): string {
  if (!/^\s*multipart\//i.test(contentType)) return body

  const match = /;\s*boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(contentType)
  if (!match) return body

  const delimiter = "--" + (match[1] ?? match[2])
  const lines = body.split("\n")
  let inHeaders = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()
    const closing = line === delimiter + "--"
    if (line === delimiter || closing) {
      // The line break preceding a boundary belongs to the boundary.
      if (i > 0 && !lines[i - 1].endsWith("\r")) lines[i - 1] += "\r"
      inHeaders = !closing
    } else if (!inHeaders) {
      continue
    } else if (lines[i] === "" || lines[i] === "\r") {
      inHeaders = false
    }

    if (i < lines.length - 1 && !lines[i].endsWith("\r")) lines[i] += "\r"
    if (closing) break
  }

  return lines.join("\n")
}
