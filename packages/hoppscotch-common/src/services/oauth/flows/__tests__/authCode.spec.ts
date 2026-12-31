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
  let getRandomValuesMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setLocalConfigMock.mockClear()
    let callCount = 0
    getRandomValuesMock = vi.fn((arr: Uint8Array) => {
      const fillByte = callCount++ === 0 ? 0 : 1
      arr.fill(fillByte)
      return arr
    })
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValuesMock,
      subtle: {
        digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer),
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("generates a fresh 64-char CSPRNG code_verifier without Math.random", async () => {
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
    expect(getRandomValuesMock).toHaveBeenCalledTimes(2)
    expect(E.isRight(result)).toBe(true)
    expect(setLocalConfigMock).toHaveBeenCalledWith(
      "oauth_temp_config",
      expect.any(String)
    )

    const stored = setLocalConfigMock.mock.calls[0][1] as string
    const parsed = JSON.parse(stored)
    expect(parsed.fields.state).toBe("A".repeat(64))
    expect(parsed.fields.codeVerifier).toBe("B".repeat(64))
    expect(parsed.fields.codeVerifier).not.toBe(parsed.fields.state)
  })
})
