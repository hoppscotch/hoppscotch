import { describe, expect, it } from "vitest"
import type { OpenAPIV3, OpenAPIV3_1 as OpenAPIV31 } from "openapi-types"

import { generateRequestBodyExampleFromMediaObject as generateV3Example } from "../example-generators/v3"
import { generateRequestBodyExampleFromMediaObject as generateV31Example } from "../example-generators/v31"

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
    expect(
      generateV31Example({
        schema: { type: "boolean" },
        example: false,
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(false)

    expect(
      generateV31Example({
        schema: { type: "boolean", example: false },
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(false)

    expect(
      generateV31Example({
        schema: { type: "boolean", examples: [false] },
      } as OpenAPIV31.MediaTypeObject)
    ).toBe(false)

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
})
