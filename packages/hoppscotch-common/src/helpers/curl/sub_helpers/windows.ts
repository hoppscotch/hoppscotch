/**
 * Protect Chrome's "Copy as cURL (cmd)" arguments from the shell tokenizer.
 * Decode only this recognizable format; carets in Bash arguments are data.
 */
export const extractWindowsCurlArguments = (command: string) => {
  const unchanged = { command, restore: (value: unknown) => value }
  const start = /^\s*curl(\.exe)?\s+(?:--url\s+)?\^"/.exec(command)
  if (!start) return unchanged

  // A single caret-quoted URL is ambiguous because Bash treats carets as
  // literal characters. Check for CMD markers after parsing the first
  // argument, so marker-like text inside a Bash header cannot select CMD.
  let isWindows = Boolean(start[1])
  // Plain option names and values may precede a marker. Stop at shell quotes
  // or escapes, which can make apparent markers part of a Bash argument.
  const windowsMarkers =
    /^[^\s"'\\^]*(?:[ \t]+[^\s"'\\^]+)*(?:[ \t]*\^\r?\n|[ \t]+--?[\w-]+[ \t]+\^")/

  let prefix = "__HOPP_WINDOWS_CURL_"
  while (command.includes(prefix)) prefix += "_"

  const values = new Map<string, string>()
  const placeholders = new RegExp(`${prefix}\\d+__`, "g")
  const restore = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(restore)
    return typeof value === "string"
      ? value.replace(placeholders, (match) => values.get(match) ?? match)
      : value
  }

  let output = command.slice(0, start[0].length - 2)
  let i = output.length
  while (i < command.length) {
    if (command.startsWith("^\r\n", i) || command.startsWith("^\n", i)) {
      i += command[i + 1] === "\r" ? 3 : 2
      output += " "
      continue
    }
    if (!command.startsWith('^"', i)) {
      output += command[i++]
      continue
    }

    i += 2
    let value = ""
    let closed = false
    while (i < command.length) {
      // Older Chrome escapes literal quotes with a backslash; newer Chrome
      // doubles them. Both are distinct from the surrounding ^" delimiters.
      if (command.startsWith('^\\^"', i)) {
        value += '"'
        i += 4
      } else if (command.startsWith('\\^"', i)) {
        value += '"'
        i += 3
      } else if (command.startsWith('^"^"', i)) {
        value += '"'
        i += 4
      } else if (command.startsWith('^"', i)) {
        i += 2
        closed = true
        break
      } else if (command.startsWith("^\\^\\", i)) {
        value += "\\"
        i += 4
      } else if (command.startsWith("\\\\", i)) {
        value += "\\"
        i += 2
      } else if (command[i] === "^" && i + 1 < command.length) {
        // CMD line continuation removes the first newline. A second newline
        // (used by Chrome for multiline bodies) remains part of the value.
        if (command.startsWith("^\r\n", i)) i += 3
        else if (command.startsWith("^\n", i)) i += 2
        else {
          value += command[i + 1]
          i += 2
        }
      } else {
        value += command[i++]
      }
    }
    if (!isWindows) {
      if (!closed || !windowsMarkers.test(command.slice(i))) return unchanged
      isWindows = true
    }
    if (!closed) throw new Error("Unterminated Windows cURL argument")

    const placeholder = `${prefix}${values.size}__`
    values.set(placeholder, value)
    output += placeholder
  }

  return { command: output, restore }
}
