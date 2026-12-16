import * as E from "fp-ts/Either"
import { describe, expect, it } from "vitest"

import { hoppPostmanImporter } from "../import-export/import/postman"

const postmanCollectionWithArrayHeader = JSON.stringify({
  info: {
    name: "Array Header Import",
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [
    {
      name: "Import Array Header",
      request: {
        method: "GET",
        header: [
          {
            key: "Authorization",
            value: ["Basic xxxxx", "Basic xxxxxxxxxxxx="],
          },
          {
            key: "Content-Type",
            value: "application/x-www-form-urlencoded",
          },
        ],
        url: "https://echo.hoppscotch.io/get",
      },
    },
  ],
})

describe("Postman importer", () => {
  it("coerces array header values instead of crashing during import", async () => {
    const result = await hoppPostmanImporter([
      postmanCollectionWithArrayHeader,
    ])()

    expect(E.isRight(result)).toBe(true)

    if (E.isLeft(result)) {
      throw new Error("Expected Postman import to succeed")
    }

    expect(result.right[0].requests[0].headers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "Authorization",
          value: "Basic xxxxx,Basic xxxxxxxxxxxx=",
          active: true,
        }),
        expect.objectContaining({
          key: "Content-Type",
          value: "application/x-www-form-urlencoded",
          active: true,
        }),
      ])
    )
  })

  it("rejects an OpenAPI document instead of creating an empty collection", async () => {
    const openApiDocument = JSON.stringify({
      openapi: "3.0.3",
      info: { title: "Example API", version: "1.0.0" },
      paths: {
        "/users": { get: { responses: { "200": { description: "OK" } } } },
      },
    })

    const result = await hoppPostmanImporter([openApiDocument])()

    expect(result).toEqual(E.left("importer_invalid_file_format"))
  })

  it("rejects JSON that is not a Postman collection", async () => {
    const result = await hoppPostmanImporter([
      JSON.stringify({ hello: "world" }),
    ])()

    expect(result).toEqual(E.left("importer_invalid_file_format"))
  })

  it("still imports a valid Postman collection with no requests", async () => {
    const emptyCollection = JSON.stringify({
      info: {
        name: "Empty Collection",
        schema:
          "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      item: [],
    })

    const result = await hoppPostmanImporter([emptyCollection])()

    expect(E.isRight(result)).toBe(true)

    if (E.isLeft(result)) {
      throw new Error("Expected Postman import to succeed")
    }

    expect(result.right[0].name).toBe("Empty Collection")
    expect(result.right[0].requests).toEqual([])
  })

  it("imports a collection identified only by its schema URL", async () => {
    const schemaOnlyCollection = JSON.stringify({
      info: {
        name: "Schema Only Collection",
        schema:
          "https://schema.postman.com/collection/json/v2.1.0/draft-04/collection.json",
      },
    })

    const result = await hoppPostmanImporter([schemaOnlyCollection])()

    expect(E.isRight(result)).toBe(true)

    if (E.isLeft(result)) {
      throw new Error("Expected Postman import to succeed")
    }

    expect(result.right[0].name).toBe("Schema Only Collection")
    expect(result.right[0].requests).toEqual([])
  })
})
