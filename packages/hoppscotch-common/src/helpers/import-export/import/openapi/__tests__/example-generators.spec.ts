import { describe, expect, it } from "vitest"
import * as E from "fp-ts/Either"
import { generateRequestBodyExampleFromMediaObject as generateV3Example } from "../example-generators/v3"
import { generateRequestBodyExampleFromMediaObject as generateV31Example } from "../example-generators/v31"
import { convertOpenApiDocsToHopp } from "../index"
import yaml from "js-yaml"

const FALSY_EXAMPLES = [
  { label: "false", value: false },
  { label: "0", value: 0 },
  { label: "empty string", value: "" },
  { label: "null", value: null },
]

describe("OpenAPI example generators preserve explicit falsy examples", () => {
  describe.each(FALSY_EXAMPLES)("example: $label", ({ value }) => {
    it("OpenAPI 3.0 media-level example is kept", () => {
      const result = generateV3Example({
        schema: { type: "boolean" },
        example: value,
      } as any)
      expect(result).toEqual(value)
    })

    it("OpenAPI 3.1 media-level example is kept", () => {
      const result = generateV31Example({
        schema: { type: "boolean" },
        example: value,
      } as any)
      expect(result).toEqual(value)
    })

    it("OpenAPI 3.0 schema-level example is kept", () => {
      const result = generateV3Example({
        schema: { type: "boolean", example: value },
      } as any)
      expect(result).toEqual(value)
    })

    it("OpenAPI 3.1 schema-level example is kept", () => {
      const result = generateV31Example({
        schema: { type: "boolean", example: value },
      } as any)
      expect(result).toEqual(value)
    })
  })

  it("issue #6940: explicit false example on a boolean media type stays false", () => {
    expect(
      generateV3Example({
        schema: { type: "boolean" },
        example: false,
      } as any)
    ).toBe(false)
  })

  it("still generates a placeholder when no example is provided", () => {
    expect(generateV3Example({ schema: { type: "boolean" } } as any)).toBe(true)
    expect(generateV31Example({ schema: { type: "boolean" } } as any)).toBe(
      true
    )
  })
})

describe("OpenAPI import end-to-end for issue #6940", () => {
  it("imports an explicit false request body example as false", async () => {
    const spec = `openapi: 3.0.3
info: { title: Import check, version: "1" }
paths:
  /flags:
    post:
      requestBody:
        content:
          application/json:
            schema: { type: boolean }
            example: false
      responses:
        "204": { description: OK }
`

    // Validation runs in a web worker that is not available under jsdom, so
    // convert the parsed document directly.
    const doc = yaml.load(spec) as any
    const result = await convertOpenApiDocsToHopp([doc])()
    expect(E.isRight(result)).toBe(true)
    if (E.isLeft(result)) return

    const request = result.right[0].requests[0] as any
    expect(request.body.body).toBe("false")
  })
})
