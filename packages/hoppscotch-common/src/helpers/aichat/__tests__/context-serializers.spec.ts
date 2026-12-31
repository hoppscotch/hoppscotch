import { describe, expect, it } from "vitest"
import { makeCollection, type HoppCollection } from "@hoppscotch/data"
import { buildSchema, printType } from "graphql"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import {
  serializeCollections,
  serializeGQLSchema,
  truncateText,
} from "../context-serializers"

/** A lone surrogate makes the provider reject the whole request body. */
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

describe("truncateText", () => {
  it("never splits an emoji at the cut", () => {
    const text = "x\u{1F600} followed by a long tail"
    const out = truncateText(text, 14)

    expect(out).not.toMatch(LONE_SURROGATE)
    expect(out).toBe("x…[truncated]")
    expect(out.length).toBeLessThanOrEqual(14)
  })

  it("keeps text under the cap untouched", () => {
    expect(truncateText("\u{1F600}", 2)).toBe("\u{1F600}")
  })

  it("includes the marker within every positive cap", () => {
    const value = "hello world, with a long tail"
    const marker = "…[truncated]"

    for (const cap of [1, 5, marker.length, marker.length + 1, 20]) {
      const out = truncateText(value, cap)
      expect(out.length).toBeLessThanOrEqual(cap)
      expect(out).toBe(
        cap <= marker.length
          ? marker.slice(0, cap)
          : value.slice(0, cap - marker.length) + marker
      )
    }
    expect(truncateText("hello", 5)).toBe("hello")
    expect(truncateText(value, 0.5)).toBe("")
    expect(truncateText(value, 13.5)).toBe(`h${marker}`)
  })

  it("cuts nothing when there is no room", () => {
    expect(truncateText("hello", 0)).toBe("")
    expect(truncateText("hello", -5)).toBe("")
  })
})

describe("serializeCollections", () => {
  const folder = (
    name: string,
    folders: HoppCollection[] = [],
    requests = 0
  ): HoppCollection =>
    makeCollection({
      name,
      folders,
      requests: Array.from({ length: requests }, (_, i) => ({
        ...getDefaultRESTRequest(),
        name: `${name}-req${i}`,
      })),
      auth: { authType: "inherit", authActive: true },
      headers: [],
      variables: [],
    } as never)

  it("says when folders nest deeper than the outline shows", () => {
    const tree = [
      folder("Root", [
        folder("L1", [
          folder("L2", [folder("L3", [folder("L4-Deep", [], 1)])]),
        ]),
      ]),
    ]
    const out = serializeCollections(tree)

    expect(out).not.toContain("L4-Deep")
    expect(out).toContain("…1 more folder nested deeper")
  })

  it("adds no marker when nothing is hidden", () => {
    const out = serializeCollections([folder("Root", [folder("L1", [], 1)])])

    expect(out).not.toMatch(/nested deeper|truncated/)
  })

  const MORE = "…(truncated — more collections/requests exist)"

  it("stops at maxLines and says more exist", () => {
    const out = serializeCollections([folder("Root", [], 10)], 4)
    const lines = out.split("\n")

    expect(lines).toHaveLength(6)
    expect(lines.at(-2)).toBe("  - GET Root-req2")
    expect(lines.at(-1)).toBe(MORE)
  })

  it("stays within maxChars, the note included", () => {
    const out = serializeCollections([folder("Root", [], 50)], 80, 300)

    expect(out.length).toBeLessThanOrEqual(300)
    expect(out.endsWith(`\n${MORE}`)).toBe(true)
    expect(out).toContain("Root-req0")
  })

  const FLOOR = `### Collections\n${MORE}`

  it("holds caps below the header and note", () => {
    const tree = [folder("Root", [], 3)]

    for (const cap of [0, 1, 10, 15, 16, FLOOR.length - 1]) {
      expect(serializeCollections(tree, 80, cap)).toBe(FLOOR.slice(0, cap))
    }
    expect(serializeCollections(tree, 80, -1)).toBe("")
    expect(serializeCollections([], 80, 5)).toBe("### C")
  })

  it("fills the cap exactly at the boundary", () => {
    const tree = [folder("Root", [], 3)]
    const oneLine = `### Collections\n- Root/\n${MORE}`

    expect(serializeCollections(tree, 80, FLOOR.length)).toBe(FLOOR)
    expect(serializeCollections(tree, 80, oneLine.length - 1)).toBe(FLOOR)
    expect(serializeCollections(tree, 80, oneLine.length)).toBe(oneLine)
  })
})

describe("serializeGQLSchema", () => {
  const fields = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => `  ${prefix}${i}(id: ID!): Thing`).join(
      "\n"
    )
  // Three roots each past rootBudget, plus types that never fit.
  const schema = buildSchema(`
    type Query {
${fields("findThingNumber", 100)}
    }
    type Mutation {
${fields("updateThingNumber", 100)}
    }
    type Subscription {
${fields("watchThingNumber", 100)}
    }
    type Thing { id: ID!, name: String }
    type Other { id: ID! }
  `)

  it("keeps three long roots and the note within the budget", () => {
    const out = serializeGQLSchema(schema)

    expect(out.length).toBeLessThanOrEqual(6000)
    expect(out).toContain("type Query {")
    expect(out).toContain("type Mutation {")
    expect(out).toContain("type Subscription {")
    expect(out.endsWith("…(schema truncated — more types exist)")).toBe(true)
  })

  it("holds a tight budget too", () => {
    for (const budget of [0, 10, 50, 150, 400, 1000]) {
      expect(
        serializeGQLSchema(schema, budget, 200).length
      ).toBeLessThanOrEqual(budget)
    }
  })

  it("ships every type when they fit", () => {
    const small = buildSchema(
      "type Query { thing: Thing } type Thing { id: ID! }"
    )
    const out = serializeGQLSchema(small)

    expect(out).toContain("type Thing {")
    expect(out).not.toContain("truncated")
  })

  it("says the schema was cut when a root type is truncated", () => {
    const big = buildSchema(`
      type Query {
${fields("findThingNumber", 100)}
      }
      type Thing { id: ID! }
    `)

    const out = serializeGQLSchema(big)

    expect(out).toContain("…[truncated]")
    expect(out).toContain("type Thing {")
    expect(out.endsWith("…(schema truncated — more types exist)")).toBe(true)
    expect(out.length).toBeLessThanOrEqual(6000)
  })

  it("uses the full root cap including the marker only once", () => {
    const out = serializeGQLSchema(schema, 6000, 40)
    const root = out.split("\n\n")[1]

    expect(root).toBe(
      printType(schema.getQueryType()!).slice(0, 40 - "…[truncated]".length) +
        "…[truncated]"
    )
    expect(root).toHaveLength(40)
  })

  it("still ships the named types when a root has no room at all", () => {
    const big = buildSchema(`
      type Query {
${fields("findThingNumber", 100)}
      }
      type Thing { id: ID! }
    `)

    const out = serializeGQLSchema(big, 6000, 0)

    expect(out).toContain("type Thing {")
    expect(out.endsWith("…(schema truncated — more types exist)")).toBe(true)
  })
})
