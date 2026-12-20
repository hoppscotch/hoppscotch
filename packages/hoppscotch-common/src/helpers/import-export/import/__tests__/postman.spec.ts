import * as E from "fp-ts/Either"
import { describe, expect, it } from "vitest"

import { hoppPostmanImporter } from "../postman"

const example = (name: string, page: number) => ({
  name,
  originalRequest: {
    method: "GET",
    url: `http://example.com/ex?page=${page}`,
  },
  status: "OK",
  code: 200,
  header: [],
  body: JSON.stringify({ page }),
})

const importExamples = async (responses: object[]) => {
  const collection = {
    info: {
      name: "Examples Demo",
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: [
      {
        name: "Examples request",
        request: { method: "GET", url: "http://example.com/ex" },
        response: responses,
      },
    ],
  }

  const result = await hoppPostmanImporter([JSON.stringify(collection)])()
  if (E.isLeft(result)) throw new Error(`importer failed: ${result.left}`)

  return result.right[0].requests[0].responses as Record<
    string,
    { name: string; body: string }
  >
}

describe("hoppPostmanImporter — duplicate example names", () => {
  it("keeps every example when Postman responses share a name", async () => {
    const responses = await importExamples([
      example("Success", 1),
      example("Success", 2),
    ])

    expect(Object.keys(responses)).toEqual(["Success", "Success (2)"])
    expect(responses["Success"].name).toBe("Success")
    expect(responses["Success"].body).toBe('{"page":1}')
    expect(responses["Success (2)"].name).toBe("Success (2)")
    expect(responses["Success (2)"].body).toBe('{"page":2}')
  })

  it("numbers past an existing suffixed example without colliding", async () => {
    const responses = await importExamples([
      example("Success", 1),
      example("Success (2)", 2),
      example("Success", 3),
    ])

    expect(Object.keys(responses)).toEqual([
      "Success",
      "Success (2)",
      "Success (3)",
    ])
    expect(
      Object.keys(responses).map((key) => responses[key].body)
    ).toEqual(['{"page":1}', '{"page":2}', '{"page":3}'])
  })

  it("keeps an originally unique suffixed name when duplicates precede it", async () => {
    const responses = await importExamples([
      example("Success", 1),
      example("Success", 2),
      example("Success (2)", 3),
    ])

    expect(Object.keys(responses)).toEqual([
      "Success",
      "Success (3)",
      "Success (2)",
    ])
    expect(
      Object.keys(responses).map((key) => responses[key].body)
    ).toEqual(['{"page":1}', '{"page":2}', '{"page":3}'])
  })
})
