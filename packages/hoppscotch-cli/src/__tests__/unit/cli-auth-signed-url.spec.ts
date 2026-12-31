import { describe, expect, test, vi } from "vitest";
import { Environment, HoppRESTRequest } from "@hoppscotch/data";
import * as E from "fp-ts/Either";

// Capture what the AWS signer is constructed with — the signature has to
// cover the URL actually sent, including Parameters-tab entries.
const signerCalls = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("aws4fetch", () => ({
  AwsV4Signer: class {
    constructor(opts: Record<string, unknown>) {
      signerCalls.push(opts);
    }
    async sign() {
      // Echo back the signing URL plus a fake signature param, like aws4fetch
      // does in QUERY_PARAMS mode, so we can assert no duplicates are added.
      const url = new URL(String((signerCalls.at(-1) as any)?.url ?? "https://example.com"));
      url.searchParams.set("X-Amz-Signature", "fakesig");
      return { headers: new Map(), url };
    }
  },
}));

// Digest auth performs a live 401 probe; stub it so the test stays offline
// and we can assert the uri the header is computed over.
const digestProbe = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock("../../utils/auth/digest", async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    fetchInitialDigestAuthInfo: async (url: string) => {
      digestProbe.urls.push(url);
      return { realm: "test", nonce: "abc123", qop: "auth", algorithm: "MD5" };
    },
  };
});

const { getEffectiveRESTRequest } = await import("../../utils/pre-request");

const emptyEnv: Environment = {
  v: 2,
  id: "env",
  name: "env",
  variables: [],
} as unknown as Environment;

const baseRequest = (overrides: Record<string, unknown>): HoppRESTRequest =>
  ({
    v: "1",
    name: "Signed",
    method: "GET",
    endpoint: "https://example.com/path",
    params: [
      { active: true, key: "page", value: "2", description: "" },
      { active: false, key: "ignored", value: "x", description: "" },
      { active: true, key: "", value: "empty-key", description: "" },
    ],
    headers: [],
    preRequestScript: "",
    testScript: "",
    body: { contentType: null, body: null },
    requestVariables: [],
    ...overrides,
  }) as unknown as HoppRESTRequest;

describe("CLI signing auth covers Parameters-tab entries (#6961)", () => {
  test("aws-signature (HEADERS) signs endpoint + active params", async () => {
    signerCalls.length = 0;
    const req = baseRequest({
      auth: {
        authType: "aws-signature",
        authActive: true,
        accessKey: "AKIAEXAMPLE",
        secretKey: "secret",
        region: "us-east-1",
        serviceName: "execute-api",
        serviceToken: "",
        addTo: "HEADERS",
      },
    });

    const result = await getEffectiveRESTRequest(req, emptyEnv);
    expect(E.isRight(result)).toBe(true);
    expect(signerCalls).toHaveLength(1);

    const signedUrl = new URL(String(signerCalls[0].url));
    expect(signedUrl.pathname).toBe("/path");
    expect(signedUrl.searchParams.get("page")).toBe("2");
    expect(signedUrl.searchParams.has("ignored")).toBe(false);
  });

  test("aws-signature (QUERY_PARAMS) does not re-add params already in the endpoint or Parameters tab", async () => {
    signerCalls.length = 0;
    const req = baseRequest({
      endpoint: "https://example.com/path?token=abc",
      auth: {
        authType: "aws-signature",
        authActive: true,
        accessKey: "AKIAEXAMPLE",
        secretKey: "secret",
        region: "us-east-1",
        serviceName: "execute-api",
        serviceToken: "",
        addTo: "QUERY_PARAMS",
      },
    });

    const result = await getEffectiveRESTRequest(req, emptyEnv);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const keys = result.right.effectiveRequest.effectiveFinalParams.map(
      (p: any) => p.key
    );
    // Endpoint query stays on the URL; Parameters tab stays once; signer
    // additions (X-Amz-Signature) are appended exactly once.
    expect(keys.filter((k: string) => k === "page")).toHaveLength(1);
    expect(keys.filter((k: string) => k === "token")).toHaveLength(0);
    expect(keys.filter((k: string) => k === "X-Amz-Signature")).toHaveLength(1);
    expect(result.right.effectiveRequest.effectiveFinalURL).toContain("token=abc");
  });

  test("hawk header is computed over endpoint + active params", async () => {
    const req = baseRequest({
      auth: {
        authType: "hawk",
        authActive: true,
        authId: "dh37fg3eb3jdsknlre19",
        authKey: "werxhqb98fhajkndgasd",
        algorithm: "sha256",
        includePayloadHash: false,
        nonce: "fixednonce",
        timestamp: "1700000000",
      },
    });

    const result = await getEffectiveRESTRequest(req, emptyEnv);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const hawk = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h: any) => h.key === "Authorization"
    );
    expect(hawk?.value).toMatch(/^Hawk /);
    // HAWK MAC covers resource = path?query. Recompute with query present
    // vs absent must differ; the header from the fixed code must equal the
    // header computed over the full URL. We verify by checking the mac
    // changes when params change (regression: previously params ignored).
    const reqNoParams = baseRequest({
      params: [],
      auth: (req as any).auth,
    });
    const result2 = await getEffectiveRESTRequest(reqNoParams, emptyEnv);
    expect(E.isRight(result2)).toBe(true);
    if (!E.isRight(result2)) return;
    const hawk2 = result2.right.effectiveRequest.effectiveFinalHeaders.find(
      (h: any) => h.key === "Authorization"
    );
    expect(hawk?.value).not.toBe(hawk2?.value);
  });

  test("digest uri includes active params", async () => {
    digestProbe.urls.length = 0;
    const req = baseRequest({
      auth: {
        authType: "digest",
        authActive: true,
        username: "user",
        password: "pass",
        realm: "",
        nonce: "",
        algorithm: "MD5",
        qop: "",
        opaque: "",
        disableRetry: false,
      },
    });

    const result = await getEffectiveRESTRequest(req, emptyEnv);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const header = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h: any) => h.key === "Authorization"
    )?.value as string;
    expect(header).toContain('uri="/path?page=2"');
  });
});
