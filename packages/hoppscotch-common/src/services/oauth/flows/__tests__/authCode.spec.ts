import { describe, expect, it, vi, beforeEach, afterEach } from "vitest"
import * as E from "fp-ts/Either"

const { setLocalConfigMock } = vi.hoisted(() => ({
  setLocalConfigMock: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("~/modules/dioc", () => ({
  getService: () => ({
    setLocalConfig: setLocalConfigMock,
    getLocalConfig: vi.fn(),
  }),
}))

vi.mock("~/services/persistence", () => ({
  PersistenceService: class {},
}))

vi.mock("~/services/kernel-interceptor.service", () => ({
  KernelInterceptorService: class {},
}))

import authCodeFlow, { getDefaultAuthCodeOauthFlowParams } from "../authCode"

describe("authCode PKCE code_verifier", () => {
  beforeEach(() => {
    setLocalConfigMock.mockClear()
    vi.stubGlobal("crypto", {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) {
          arr[i] = i % 256
        }
        return arr
      },
      subtle: {
        digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer),
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("generates a 64-char CSPRNG code_verifier without Math.random", async () => {
    const mathRandomSpy = vi.spyOn(Math, "random")

    const result = await authCodeFlow.init({
      ...getDefaultAuthCodeOauthFlowParams(),
      authEndpoint: "https://auth.example.com/authorize",
      tokenEndpoint: "https://auth.example.com/token",
      clientID: "client-123",
      isPKCE: true,
      codeVerifierMethod: "S256",
    })

    expect(mathRandomSpy).not.toHaveBeenCalled()
    expect(E.isRight(result)).toBe(true)
    expect(setLocalConfigMock).toHaveBeenCalledWith(
      "oauth_temp_config",
      expect.any(String)
    )

    const stored = setLocalConfigMock.mock.calls[0][1] as string
    const parsed = JSON.parse(stored)
    expect(parsed.fields.codeVerifier).toHaveLength(64)
    expect(parsed.fields.codeVerifier).toMatch(/^[A-Za-z0-9]+$/)
  })
})
