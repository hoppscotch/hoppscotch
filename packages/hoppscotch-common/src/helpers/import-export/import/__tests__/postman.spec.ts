import * as E from "fp-ts/Either"
import { describe, expect, it } from "vitest"

import { hoppPostmanImporter } from "../postman"

const collectionWithURL = (url: object) => ({
  info: {
    name: "Path Variables Demo",
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [{ name: "Get order", request: { method: "GET", url } }],
})

const importRequest = async (url: object) => {
  const result = await hoppPostmanImporter([
    JSON.stringify(collectionWithURL(url)),
  ])()
  if (E.isLeft(result)) throw new Error(`importer failed: ${result.left}`)
  return result.right[0].requests[0] as {
    endpoint: string
    requestVariables: { key: string; value: string }[]
  }
}

describe("hoppPostmanImporter — path variables", () => {
  it("keeps path variables in the endpoint instead of their values", async () => {
    const request = await importRequest({
      raw: "http://127.0.0.1:9099/users/:userId/orders/:orderId",
      protocol: "http",
      host: ["127", "0", "0", "1"],
      port: "9099",
      path: ["users", ":userId", "orders", ":orderId"],
      variable: [
        { key: "userId", value: "5" },
        { key: "orderId", value: "42" },
      ],
    })

    expect(request.endpoint).toBe(
      "http://127.0.0.1:9099/users/<<userId>>/orders/<<orderId>>"
    )
    expect(
      request.requestVariables.map(({ key, value }) => ({ key, value }))
    ).toEqual([
      { key: "userId", value: "5" },
      { key: "orderId", value: "42" },
    ])
  })

  it("leaves segments without a matching variable and the port untouched", async () => {
    const request = await importRequest({
      raw: "http://127.0.0.1:9099/users/:userId/a:b/:other?page=2",
      protocol: "http",
      host: ["127", "0", "0", "1"],
      port: "9099",
      path: ["users", ":userId", "a:b", ":other"],
      query: [{ key: "page", value: "2" }],
      variable: [{ key: "userId", value: "5" }],
    })

    expect(request.endpoint).toBe(
      "http://127.0.0.1:9099/users/<<userId>>/a:b/:other"
    )
  })

  it("still converts Postman {{variables}} in the endpoint", async () => {
    const request = await importRequest({
      raw: "{{baseUrl}}/users/:userId",
      host: ["{{baseUrl}}"],
      path: ["users", ":userId"],
      variable: [{ key: "userId", value: "5" }],
    })

    expect(request.endpoint).toBe("<<baseUrl>>/users/<<userId>>")
  })
})
