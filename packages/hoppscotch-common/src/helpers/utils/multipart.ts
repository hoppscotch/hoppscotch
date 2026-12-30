// Only MIME framing needs CRLF. Rewriting the entire body would also
// change embedded text and signed payloads.
export function normalizeMultipartFraming(
  body: string,
  contentType: string
): string {
  if (!/^\s*multipart\//i.test(contentType)) return body

  // Skip quoted strings as a unit, including any escaped quotes or semicolons.
  const parameters = contentType.match(/(?:[^;"]|"(?:\\.|[^"\\])*")+/g)
  const boundary = parameters
    ?.slice(1)
    .map((part) => /^\s*boundary\s*=\s*(?:"((?:\\.|[^"\\])+)"|([^\s";]+))\s*$/i.exec(part))
    .find((part) => part !== null)
  if (!boundary) return body

  const delimiter = "--" + (boundary[1]?.replace(/\\(.)/g, "$1") ?? boundary[2])
  const lines = body.split("\n")
  let inHeaders = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/[ \t]*\r?$/, "")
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
