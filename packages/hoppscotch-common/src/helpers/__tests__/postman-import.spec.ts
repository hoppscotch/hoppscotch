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
  it.each([
    {
      source: "the raw body language",
      activeHeaders: [],
      expected: "application/json",
    },
    {
      source: "the first active Content-Type",
      activeHeaders: [
        { key: "content-TYPE", value: "application/xml" },
        { key: "Content-Type", value: "text/html" },
      ],
      expected: "application/xml",
    },
  ])(
    "ignores disabled Content-Type and uses $source",
    async ({ activeHeaders, expected }) => {
      const raw = '{"title":"Dune"}'
      const collection = JSON.stringify({
        info: {
          name: "Raw body import",
          schema:
            "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        item: [
          {
            name: "Create book",
            request: {
              method: "POST",
              url: "https://example.com/books",
              header: [
                { key: "Content-Type", value: "text/plain", disabled: true },
                ...activeHeaders,
              ],
              body: {
                mode: "raw",
                raw,
                options: { raw: { language: "json" } },
              },
            },
          },
        ],
      })

      const result = await hoppPostmanImporter([collection])()
      if (E.isLeft(result)) {
        throw new Error("Expected Postman import to succeed")
      }

      const request = result.right[0].requests[0]
      expect(request.body).toEqual({ contentType: expected, body: raw })
      expect(request.headers[0]).toMatchObject({
        key: "Content-Type",
        value: "text/plain",
        active: false,
      })
    }
  )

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
})
