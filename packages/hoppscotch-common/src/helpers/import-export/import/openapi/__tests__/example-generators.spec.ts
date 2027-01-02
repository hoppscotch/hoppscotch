import { describe, expect, it } from "vitest"
import type { OpenAPIV3, OpenAPIV3_1 as OpenAPIV31 } from "openapi-types"
import * as E from "fp-ts/Either"
import yaml from "js-yaml"

import { generateRequestBodyExampleFromMediaObject as generateV3Example } from "../example-generators/v3"
import { generateRequestBodyExampleFromMediaObject as generateV31Example } from "../example-generators/v31"
import { convertOpenApiDocsToHopp } from "../index"

describe("OpenAPI request body example generators — falsy example values", () => {
  it("preserves falsy media-level examples in OpenAPI 3.0", () => {
    expect(
      generateV3Example({
        schema: { type: "boolean" },
        example: false,
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(false)

    expect(
      generateV3Example({
        schema: { type: "integer" },
        example: 0,
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(0)

    expect(
      generateV3Example({
        schema: { type: "string" },
        example: "",
      } as OpenAPIV3.MediaTypeObject)
    ).toBe("")

    expect(
      generateV3Example({
        schema: { type: "string" },
        example: null,
      } as OpenAPIV3.MediaTypeObject)
    ).toBeNull()
  })

  it("preserves falsy schema-level examples in OpenAPI 3.0", () => {
    expect(
      generateV3Example({
        schema: { type: "boolean", example: false },
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(false)

    expect(
      generateV3Example({
        schema: { type: "integer", example: 0 },
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(0)

    expect(
      generateV3Example({
        schema: { type: "string", example: "" },
      } as OpenAPIV3.MediaTypeObject)
    ).toBe("")

    expect(
      generateV3Example({
        schema: { type: "string", example: null },
      } as OpenAPIV3.MediaTypeObject)
    ).toBeNull()

    expect(
      generateV3Example({
        schema: {
          type: "object",
          properties: {
            enabled: { type: "boolean", example: false },
            count: { type: "integer", example: 0 },
            label: { type: "string", example: "" },
          },
        },
      } as OpenAPIV3.MediaTypeObject)
    ).toEqual({
      enabled: false,
      count: 0,
      label: "",
    })
  })

  it("preserves falsy media-level and schema-level examples in OpenAPI 3.1", () => {
    for (const [type, example] of [
      ["boolean", false],
      ["integer", 0],
      ["string", ""],
      ["string", null],
    ] as const) {
      expect(
        generateV31Example({
          schema: { type },
          example,
        } as OpenAPIV31.MediaTypeObject)
      ).toBe(example)

      expect(
        generateV31Example({
          schema: { type, example },
        } as OpenAPIV31.MediaTypeObject)
      ).toBe(example)

      expect(
        generateV31Example({
          schema: { type, examples: [example] },
        } as OpenAPIV31.MediaTypeObject)
      ).toBe(example)
    }

    expect(
      generateV31Example({
        schema: {
          type: "object",
          properties: {
            enabled: { type: "boolean", example: false },
            count: { type: "integer", example: 0 },
            label: { type: "string", example: "" },
          },
        },
      } as OpenAPIV31.MediaTypeObject)
    ).toEqual({
      enabled: false,
      count: 0,
      label: "",
    })
  })

  it("preserves falsy values in a media-level examples map", () => {
    expect(
      generateV3Example({
        examples: { first: { value: false } },
        schema: { type: "boolean" },
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(false)

    expect(
      generateV31Example({
        examples: { first: { value: false } },
        schema: { type: "boolean" },
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(false)
  })

  it("generates placeholders when no example is given", () => {
    expect(
      generateV3Example({
        schema: { type: "boolean" },
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(true)

    expect(
      generateV31Example({
        schema: { type: "boolean" },
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(true)
  })

  it("falls back to schema generation when examples collections are empty", () => {
    expect(
      generateV3Example({
        examples: {},
        schema: { type: "boolean" },
      } as OpenAPIV3.MediaTypeObject)
    ).toBe(true)

    expect(
      generateV3Example({
        examples: {},
      } as OpenAPIV3.MediaTypeObject)
    ).toBe("")

    expect(
      generateV31Example({
        examples: {},
        schema: { type: "boolean" },
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(true)

    expect(
      generateV31Example({
        examples: {},
      } as OpenAPIV31.MediaTypeObject)
    ).toBe("")

    expect(
      generateV31Example({
        schema: { type: "boolean", examples: [] },
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(true)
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
