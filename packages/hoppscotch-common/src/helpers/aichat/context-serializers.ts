import type { HoppCollection, HoppRESTRequest } from "@hoppscotch/data"
import {
  GraphQLSchema,
  isIntrospectionType,
  isSpecifiedScalarType,
  printType,
} from "graphql"

/**
 * Serializers for context the assistant fetches ON DEMAND (via the
 * get_graphql_schema / list_collections tools) rather than receiving on every
 * call — they are the largest pieces of context and rarely needed.
 */

const TRUNCATED = "…[truncated]"

/** Cuts at `max`, including the marker, without splitting an emoji. */
export const truncateText = (value: string, max: number) => {
  const limit = Math.floor(max)
  if (!(limit > 0)) return ""
  if (value.length <= limit) return value
  if (limit <= TRUNCATED.length) return TRUNCATED.slice(0, limit)

  const budget = limit - TRUNCATED.length
  const code = value.charCodeAt(budget - 1)
  const cut = code >= 0xd800 && code <= 0xdbff ? budget - 1 : budget
  return `${value.slice(0, cut)}${TRUNCATED}`
}

const SCHEMA_SEP = "\n\n"
const MORE_TYPES = "…(schema truncated — more types exist)"

/**
 * Compact SDL snapshot of an introspected schema, at most `totalBudget`
 * characters. The operation roots (Query / Mutation / Subscription) go first
 * — they name every operation the endpoint offers — each cut to `rootBudget`,
 * and the remaining named types follow until the budget runs out, since real
 * schemas can be megabytes.
 */
export const serializeGQLSchema = (
  schema: GraphQLSchema,
  totalBudget = 6000,
  rootBudget = 2000
): string => {
  const parts: string[] = ["### GraphQL schema (introspected)"]
  // The note is held back up front: adding it never breaks a budget that fits it.
  let used = parts[0].length + SCHEMA_SEP.length + MORE_TYPES.length
  const room = () => totalBudget - used - SCHEMA_SEP.length
  const add = (text: string) => {
    parts.push(text)
    used += SCHEMA_SEP.length + text.length
  }

  const roots = [
    schema.getQueryType(),
    schema.getMutationType(),
    schema.getSubscriptionType(),
  ].filter((t): t is NonNullable<typeof t> => !!t)
  const rootNames = new Set(roots.map((t) => t.name))

  let truncated = false
  let rootTruncated = false
  for (const t of roots) {
    const printed = printType(t)
    const roomLeft = room()
    const max = Math.min(rootBudget, roomLeft)
    if (printed.length <= max) add(printed)
    else if (max > TRUNCATED.length) {
      add(truncateText(printed, max))
      rootTruncated = true
    } else if (rootBudget < roomLeft) {
      // The root's own cap is the limit, not the overall budget, so the
      // named types that still fit are kept.
      rootTruncated = true
    } else truncated = true
  }

  for (const t of Object.values(schema.getTypeMap())) {
    if (truncated) break
    if (rootNames.has(t.name)) continue
    if (isIntrospectionType(t) || isSpecifiedScalarType(t)) continue
    const printed = printType(t)
    if (printed.length > room()) truncated = true
    else add(printed)
  }
  if (truncated || rootTruncated) parts.push(MORE_TYPES)

  // Only a budget below the header and note overflows here; clip it.
  return parts.join(SCHEMA_SEP).slice(0, Math.max(0, totalBudget))
}

/** Deepest folder level the outline walks; deeper ones are counted, not listed. */
const MAX_DEPTH = 3

const MORE_COLLECTIONS = "…(truncated — more collections/requests exist)"

/** Compact outline of a collection tree, at most `maxChars` characters. */
export const serializeCollections = (
  collections: HoppCollection[],
  maxLines = 80,
  maxChars = 7000
): string => {
  const lines: string[] = ["### Collections"]
  let count = 0
  // The note's line is held back up front: adding it never breaks a cap that fits it.
  let used = lines[0].length + 1 + MORE_COLLECTIONS.length
  let truncated = false

  const push = (line: string): boolean => {
    if (count >= maxLines || used + line.length + 1 > maxChars) {
      truncated = true
      return false
    }
    lines.push(line)
    count += 1
    used += line.length + 1
    return true
  }

  const walk = (nodes: HoppCollection[], depth: number) => {
    for (const c of nodes) {
      if (truncated) return
      if (!push(`${"  ".repeat(depth)}- ${c.name || "Untitled"}/`)) return
      for (const req of c.requests ?? []) {
        const r = req as HoppRESTRequest
        const kind = "method" in r && r.method ? r.method : "GQL"
        if (
          !push(
            `${"  ".repeat(depth + 1)}- ${kind} ${
              r.name || r.endpoint || "request"
            }`
          )
        ) {
          return
        }
      }
      const folders = c.folders ?? []
      if (depth < MAX_DEPTH) {
        walk(folders, depth + 1)
      } else if (folders.length) {
        const n = folders.length
        push(
          `${"  ".repeat(depth + 1)}- …${n} more folder${n > 1 ? "s" : ""} nested deeper`
        )
      }
    }
  }

  walk(collections, 0)
  if (truncated) lines.push(MORE_COLLECTIONS)
  // Only a cap below the header and note overflows here; clip it.
  return lines.join("\n").slice(0, Math.max(0, maxChars))
}
