import { describe, expect, it, vi } from "vitest"
import { TestContainer } from "dioc/testing"
import * as E from "fp-ts/Either"
import type { RelayRequest, RelayResponse } from "@hoppscotch/kernel"
import { MediaType } from "@hoppscotch/kernel"

import { CookieJarService } from "~/services/cookie-jar.service"
import { KernelInterceptorProxyStore } from "../store"
import { ProxyKernelInterceptorService } from "../index"

const relayMock = vi.hoisted(() => ({ execute: vi.fn() }))

vi.mock("~/kernel/relay", () => ({
  Relay: { execute: relayMock.execute },
}))
vi.mock("~/modules/i18n", () => ({
  getI18n: () => (key: string) => key,
}))
vi.mock("~/helpers/functional/process-request", () => ({
  preProcessRelayRequest: (request: RelayRequest) => request,
}))
vi.mock("~/components/settings/Proxy.vue", () => ({ default: {} }))

const encodeBase64 = (bytes: Uint8Array) =>
  Buffer.from(bytes).toString("base64")

const encodeUtf8 = (text: string) => new TextEncoder().encode(text)

const makeProxyRelayResponse = (
  responseBytes: Uint8Array,
  contentType: string
): RelayResponse => {
  const proxyPayload = encodeUtf8(
    JSON.stringify({
      success: true,
      isBinary: true,
      status: 200,
      data: encodeBase64(responseBytes),
      statusText: "OK",
      headers: { "content-type": contentType },
    })
  )

  return {
    id: 1,
    status: 200,
    statusText: "OK",
    version: "HTTP/1.1",
    headers: { "content-type": "application/json" },
    body: {
      body: proxyPayload,
      mediaType: MediaType.APPLICATION_JSON,
    },
    meta: {
      timing: { start: 0, end: 1 },
      size: {
        headers: 0,
        body: proxyPayload.length,
        total: proxyPayload.length,
      },
    },
  }
}

const makeRequest = (): RelayRequest => ({
  id: 1,
  url: "http://127.0.0.1:43873/",
  method: "GET",
  version: "HTTP/1.1",
  headers: {},
  params: {},
  meta: { options: { cookies: false } },
})

const executeProxyRequest = async (
  responseBytes: Uint8Array,
  contentType: string
) => {
  relayMock.execute.mockReturnValue({
    cancel: async () => {},
    emitter: {},
    response: Promise.resolve(
      E.right(makeProxyRelayResponse(responseBytes, contentType))
    ),
  })

  const container = new TestContainer()
  container.bindMock(KernelInterceptorProxyStore, {
    whenReady: () => Promise.resolve(),
    getSettings: () => ({
      version: "v1",
      proxyUrl: "http://localhost:9159",
      accessToken: "",
    }),
  })
  container.bindMock(CookieJarService, {
    applyCookiesToRequest: vi.fn(async () => {}),
  })

  const service = container.bind(ProxyKernelInterceptorService)
  const result = await service.execute(makeRequest()).response

  if (E.isLeft(result)) {
    throw new Error(`Expected a response, got error: ${result.left.kind}`)
  }
  return result.right
}

const decodeBody = (body: Uint8Array) => new TextDecoder().decode(body)

describe("ProxyKernelInterceptorService response bytes", () => {
  it("keeps a text/plain body that looks like a JSON number byte for byte", async () => {
    const original = encodeUtf8("9007199254740993")
    const response = await executeProxyRequest(original, MediaType.TEXT_PLAIN)

    expect(decodeBody(response.body.body)).toBe("9007199254740993")
    expect(Array.from(response.body.body)).toEqual(Array.from(original))
  })

  it("keeps trailing zeros and whitespace in a text/plain body", async () => {
    const original = encodeUtf8("  12.3400\n")
    const response = await executeProxyRequest(original, MediaType.TEXT_PLAIN)

    expect(decodeBody(response.body.body)).toBe("  12.3400\n")
    expect(Array.from(response.body.body)).toEqual(Array.from(original))
  })

  it("keeps a JSON body with a large integer byte for byte", async () => {
    const original = encodeUtf8('{"id":9007199254740993}')
    const response = await executeProxyRequest(
      original,
      MediaType.APPLICATION_JSON
    )

    expect(decodeBody(response.body.body)).toBe('{"id":9007199254740993}')
    expect(Array.from(response.body.body)).toEqual(Array.from(original))
    expect(response.body.mediaType).toBe(MediaType.APPLICATION_JSON)
  })

  it("keeps an octet-stream body that happens to parse as JSON", async () => {
    const original = encodeUtf8("1.0")
    const response = await executeProxyRequest(
      original,
      MediaType.APPLICATION_OCTET
    )

    expect(Array.from(response.body.body)).toEqual(Array.from(original))
  })

  it("still reports a GraphQL JSON response as application/json", async () => {
    const original = encodeUtf8('{"data":{"ok":true}}')
    const response = await executeProxyRequest(
      original,
      "application/graphql-response+json"
    )

    expect(decodeBody(response.body.body)).toBe('{"data":{"ok":true}}')
    expect(response.body.mediaType).toBe(MediaType.APPLICATION_JSON)
  })
})
