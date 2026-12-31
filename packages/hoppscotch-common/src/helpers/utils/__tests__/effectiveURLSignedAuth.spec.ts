import {
  calculateHawkHeader,
  HoppRESTAuth,
  HoppRESTRequest,
} from "@hoppscotch/data"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { generateDigestAuthHeader } from "~/helpers/auth/digest"
import { createBaseRequest } from "~/helpers/auth/types/__tests__/test-utils"
import { getEffectiveRESTRequest } from "../EffectiveURL"

vi.mock("~/helpers/auth/digest", () => ({
  fetchInitialDigestAuthInfo: vi.fn().mockResolvedValue({
    realm: "realm",
    nonce: "nonce",
    qop: "auth",
    opaque: "",
    algorithm: "MD5",
  }),
  generateDigestAuthHeader: vi.fn().mockResolvedValue("Digest"),
}))

vi.mock("@hoppscotch/data", async () => ({
  ...(await vi.importActual("@hoppscotch/data")),
  calculateHawkHeader: vi.fn().mockResolvedValue("Hawk"),
}))

const digestAuth: HoppRESTAuth = {
  authActive: true,
  authType: "digest",
  username: "user",
  password: "pass",
  realm: "",
  nonce: "",
  algorithm: "MD5",
  qop: "auth",
  nc: "",
  cnonce: "",
  opaque: "",
  disableRetry: false,
}

const hawkAuth: HoppRESTAuth = {
  authActive: true,
  authType: "hawk",
  authId: "id",
  authKey: "key",
  algorithm: "sha256",
  includePayloadHash: false,
}

const environment = { v: 2 as const, id: "env", name: "Env", variables: [] }

// Every `<<$guid>>` resolves to a new value, so the signed URL only matches the
// sent one if each of them is resolved once.
const requestWithGeneratedVariables = (auth: HoppRESTAuth): HoppRESTRequest =>
  createBaseRequest({
    endpoint: "https://api.example.com/<<$guid>>",
    params: [{ active: true, key: "id", value: "<<$guid>>", description: "" }],
    auth,
  })

describe("getEffectiveRESTRequest with auth that signs the URL", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test("digest signs the generated values that are sent", async () => {
    const effective = await getEffectiveRESTRequest(
      requestWithGeneratedVariables(digestAuth),
      environment
    )

    expect(effective.effectiveFinalParams[0].value).toMatch(/^[0-9a-f-]{36}$/)
    expect(vi.mocked(generateDigestAuthHeader).mock.calls[0][0].endpoint).toBe(
      `${effective.effectiveFinalURL}?id=${effective.effectiveFinalParams[0].value}`
    )
  })

  test.each([
    ["digest", digestAuth],
    ["hawk", hawkAuth],
  ])(
    "%s neither signs nor sends a param whose key resolves to an empty string",
    async (_, auth) => {
      const effective = await getEffectiveRESTRequest(
        createBaseRequest({
          endpoint: "https://api.example.com/data",
          params: [
            { active: true, key: "<<missing>>", value: "1", description: "" },
            { active: true, key: "page", value: "2", description: "" },
          ],
          auth,
        }),
        environment
      )

      const signedURL =
        auth.authType === "digest"
          ? vi.mocked(generateDigestAuthHeader).mock.calls[0][0].endpoint
          : vi.mocked(calculateHawkHeader).mock.calls[0][0].url

      expect(effective.effectiveFinalParams.map((p) => p.key)).toEqual(["page"])
      expect(signedURL).toBe("https://api.example.com/data?page=2")
    }
  )

  test("hawk signs the generated values that are sent", async () => {
    const effective = await getEffectiveRESTRequest(
      requestWithGeneratedVariables(hawkAuth),
      environment
    )

    expect(vi.mocked(calculateHawkHeader).mock.calls[0][0].url).toBe(
      `${effective.effectiveFinalURL}?id=${effective.effectiveFinalParams[0].value}`
    )
  })
})
