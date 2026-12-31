import { describe, test, expect, vi, beforeEach } from "vitest"
import { generateHawkAuthHeaders } from "../hawk"
import { createBaseRequest, mockEnvVars } from "./test-utils"
import { applySetting } from "~/newstore/settings"
import { preProcessRelayRequest } from "~/helpers/functional/process-request"
import { HoppRESTAuth } from "@hoppscotch/data"

// Mock the calculateHawkHeader function
vi.mock("@hoppscotch/data", async () => {
  const actual = await vi.importActual("@hoppscotch/data")
  return {
    ...actual,
    calculateHawkHeader: vi.fn(),
  }
})

// Mock the getFinalBodyFromRequest function
vi.mock("~/helpers/utils/EffectiveURL", () => ({
  getFinalBodyFromRequest: vi.fn(),
}))

const { calculateHawkHeader } = await import("@hoppscotch/data")
const { getFinalBodyFromRequest } = await import("~/helpers/utils/EffectiveURL")

describe("Hawk Auth", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe("generateHawkAuthHeaders", () => {
    test("generates hawk authorization header", async () => {
      vi.mocked(calculateHawkHeader).mockResolvedValue(
        'Hawk id="test-hawk-id", ts="1234567890", nonce="abcdef", mac="xyz123"'
      )
      vi.mocked(getFinalBodyFromRequest).mockReturnValue('{"test": "data"}')

      const auth: HoppRESTAuth & { authType: "hawk" } = {
        authActive: true,
        authType: "hawk",
        authId: "<<HAWK_ID>>",
        authKey: "<<HAWK_KEY>>",
        algorithm: "sha256",
        includePayloadHash: true,
      }

      const headers = await generateHawkAuthHeaders(
        auth,
        createBaseRequest(),
        mockEnvVars
      )

      expect(headers).toHaveLength(1)
      expect(headers[0]).toEqual({
        active: true,
        key: "Authorization",
        value:
          'Hawk id="test-hawk-id", ts="1234567890", nonce="abcdef", mac="xyz123"',
        description: "",
      })
    })

    test("returns empty array for non-hawk auth type", async () => {
      const auth: HoppRESTAuth & { authType: "basic" } = {
        authActive: true,
        authType: "basic",
        username: "user",
        password: "pass",
      }

      const headers = await generateHawkAuthHeaders(
        auth,
        createBaseRequest(),
        mockEnvVars
      )

      expect(headers).toHaveLength(0)
    })

    test("handles template strings in auth parameters", async () => {
      vi.mocked(calculateHawkHeader).mockResolvedValue(
        'Hawk id="test-hawk-id", mac="xyz123"'
      )
      vi.mocked(getFinalBodyFromRequest).mockReturnValue("")

      const auth: HoppRESTAuth & { authType: "hawk" } = {
        authActive: true,
        authType: "hawk",
        authId: "<<HAWK_ID>>",
        authKey: "<<HAWK_KEY>>",
        algorithm: "sha1",
        includePayloadHash: false,
      }

      await generateHawkAuthHeaders(auth, createBaseRequest(), mockEnvVars)

      expect(calculateHawkHeader).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "test-hawk-id",
          key: "test-hawk-key",
          algorithm: "sha1",
        })
      )
    })

    test("handles optional hawk parameters", async () => {
      vi.mocked(calculateHawkHeader).mockResolvedValue(
        'Hawk id="test-hawk-id", mac="xyz123"'
      )
      vi.mocked(getFinalBodyFromRequest).mockReturnValue("")

      const auth: HoppRESTAuth & { authType: "hawk" } = {
        authActive: true,
        authType: "hawk",
        authId: "<<HAWK_ID>>",
        authKey: "<<HAWK_KEY>>",
        algorithm: "sha256",
        nonce: "custom-nonce",
        ext: "custom-ext",
        app: "custom-app",
        dlg: "custom-dlg",
        timestamp: "1234567890",
        includePayloadHash: false,
      }

      await generateHawkAuthHeaders(auth, createBaseRequest(), mockEnvVars)

      expect(calculateHawkHeader).toHaveBeenCalledWith(
        expect.objectContaining({
          nonce: "custom-nonce",
          ext: "custom-ext",
          app: "custom-app",
          dlg: "custom-dlg",
          timestamp: 1234567890,
        })
      )
    })

    describe("query parameters from the Parameters tab (#6939)", () => {
      const hawkAuth: HoppRESTAuth & { authType: "hawk" } = {
        authActive: true,
        authType: "hawk",
        authId: "dh37fgj492je",
        authKey: "hawk-secret-key",
        algorithm: "sha256",
        includePayloadHash: false,
      }

      const signedURL = () =>
        vi.mocked(calculateHawkHeader).mock.calls[0][0].url

      beforeEach(() => {
        vi.mocked(calculateHawkHeader).mockResolvedValue("Hawk")
        vi.mocked(getFinalBodyFromRequest).mockReturnValue("")
        applySetting("ENCODE_MODE", "enable")
      })

      test("includes active query parameters in the signed URL", async () => {
        const request = createBaseRequest({
          endpoint: "http://127.0.0.1:4062/hawk",
          params: [
            { active: true, key: "page", value: "2", description: "" },
            { active: false, key: "ignored", value: "1", description: "" },
            { active: true, key: "", value: "empty-key", description: "" },
          ],
        })

        await generateHawkAuthHeaders(hawkAuth, request, mockEnvVars)

        expect(signedURL()).toBe("http://127.0.0.1:4062/hawk?page=2")
      })

      test("appends Parameters tab values after query parameters already in the URL", async () => {
        const request = createBaseRequest({
          endpoint: "http://127.0.0.1:4062/hawk?a=1",
          params: [{ active: true, key: "page", value: "2", description: "" }],
        })

        await generateHawkAuthHeaders(hawkAuth, request, mockEnvVars)

        expect(signedURL()).toBe("http://127.0.0.1:4062/hawk?a=1&page=2")
      })

      test("resolves environment variables in query parameters", async () => {
        const request = createBaseRequest({
          endpoint: "http://127.0.0.1:4062/hawk",
          params: [
            {
              active: true,
              key: "user",
              value: "<<USERNAME>>",
              description: "",
            },
          ],
        })

        await generateHawkAuthHeaders(hawkAuth, request, mockEnvVars)

        expect(signedURL()).toBe("http://127.0.0.1:4062/hawk?user=testuser")
      })

      test("signs the same URL that is sent, including encoding", async () => {
        const params = [
          { active: true, key: "q", value: "a b&c", description: "" },
          { active: true, key: "page", value: "2", description: "" },
        ]
        const request = createBaseRequest({
          endpoint: "http://127.0.0.1:4062/hawk",
          params,
        })

        await generateHawkAuthHeaders(hawkAuth, request, mockEnvVars)

        const sent = preProcessRelayRequest({
          id: 1,
          url: "http://127.0.0.1:4062/hawk",
          method: "GET",
          version: "HTTP/1.1",
          headers: {},
          params: params.map((p): [string, string] => [p.key, p.value]),
        })

        expect(signedURL()).toBe(sent.url)
        expect(signedURL()).toBe(
          "http://127.0.0.1:4062/hawk?q=a%20b%26c&page=2"
        )
      })

      test("respects a disabled Encode mode", async () => {
        applySetting("ENCODE_MODE", "disable")

        const request = createBaseRequest({
          endpoint: "http://127.0.0.1:4062/hawk",
          params: [{ active: true, key: "q", value: "a b", description: "" }],
        })

        await generateHawkAuthHeaders(hawkAuth, request, mockEnvVars)

        const sent = preProcessRelayRequest({
          id: 1,
          url: "http://127.0.0.1:4062/hawk",
          method: "GET",
          version: "HTTP/1.1",
          headers: {},
          params: [["q", "a b"]],
        })

        expect(signedURL()).toBe(sent.url)
        applySetting("ENCODE_MODE", "enable")
      })
    })
  })
})
