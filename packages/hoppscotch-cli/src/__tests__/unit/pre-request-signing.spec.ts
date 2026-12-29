import { HoppRESTAuth, makeRESTRequest } from "@hoppscotch/data";
import axios from "axios";
import * as E from "fp-ts/Either";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { preRequestScriptRunner } from "../../utils/pre-request";
import { createRequest } from "../../utils/request";

const URL_WITHOUT_QUERY = "https://example.com/api";
const URL_WITH_QUERY = "https://example.com/api?page=2";
const PAGE_PARAM = {
  key: "page",
  value: "2",
  active: true,
  description: "",
};

const AWS_AUTH = {
  authType: "aws-signature" as const,
  authActive: true,
  accessKey: "access-key",
  secretKey: "secret-key",
  region: "us-east-1",
  serviceName: "execute-api",
  serviceToken: "",
  addTo: "HEADERS" as const,
};

const runPreRequest = async (
  endpoint: string,
  params: (typeof PAGE_PARAM)[],
  auth: HoppRESTAuth
) => {
  const request = makeRESTRequest({
    name: "request",
    method: "GET",
    endpoint,
    params,
    headers: [],
    preRequestScript: "",
    testScript: "",
    auth,
    body: { contentType: null, body: null },
    requestVariables: [],
    description: null,
    responses: {},
  });

  const result = await preRequestScriptRunner(
    request,
    { global: [], selected: [] },
    false
  )();

  if (E.isLeft(result)) {
    throw new Error(JSON.stringify(result.left));
  }

  return result.right.effectiveRequest;
};

const getSentURL = (request: Awaited<ReturnType<typeof runPreRequest>>) =>
  new URL(axios.getUri(createRequest(request)));

const getHeader = (
  request: Awaited<ReturnType<typeof runPreRequest>>,
  name: string
) =>
  request.effectiveFinalHeaders.find(
    ({ key }) => key.toLowerCase() === name.toLowerCase()
  )?.value;

describe("preRequestScriptRunner - signing requests with params", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("AWS Signature headers cover the params", async () => {
    const fromParams = await runPreRequest(
      URL_WITHOUT_QUERY,
      [PAGE_PARAM],
      AWS_AUTH
    );
    const fromURL = await runPreRequest(URL_WITH_QUERY, [], AWS_AUTH);

    expect(getHeader(fromParams, "Authorization")).toBe(
      getHeader(fromURL, "Authorization")
    );
  });

  test.each([
    ["the params", URL_WITHOUT_QUERY, [PAGE_PARAM]],
    ["the endpoint", URL_WITH_QUERY, []],
  ])(
    "AWS Signature query params do not repeat a param from %s",
    async (_, endpoint, params) => {
      const result = await runPreRequest(endpoint, params, {
        ...AWS_AUTH,
        addTo: "QUERY_PARAMS",
      });

      const sentURL = getSentURL(result);
      const paramKeys = result.effectiveFinalParams.map(({ key }) => key);

      expect(paramKeys).toEqual([...new Set(paramKeys)]);
      expect(sentURL.searchParams.getAll("page")).toEqual(["2"]);
      expect(sentURL.searchParams.getAll("X-Amz-Signature")).toHaveLength(1);
    }
  );

  const STALE_FIELDS = {
    "X-Amz-Date": "20200101T000000Z",
    "X-Amz-Security-Token": "stale-token",
    "X-Amz-Signature": "stale-signature",
  };

  test.each([
    [
      "the params",
      URL_WITHOUT_QUERY,
      [
        PAGE_PARAM,
        ...Object.entries(STALE_FIELDS).map(([key, value]) => ({
          ...PAGE_PARAM,
          key,
          value,
        })),
      ],
    ],
    [
      "the endpoint",
      `${URL_WITH_QUERY}&${new URLSearchParams(STALE_FIELDS)}`,
      [],
    ],
  ])(
    "AWS Signature query params replace signer fields left in %s",
    async (_, endpoint, params) => {
      const auth = {
        ...AWS_AUTH,
        serviceToken: "session-token",
        addTo: "QUERY_PARAMS" as const,
      };

      const stale = await runPreRequest(endpoint, params, auth);
      const clean = await runPreRequest(URL_WITH_QUERY, [], auth);

      expect([...getSentURL(stale).searchParams].sort()).toEqual(
        [...getSentURL(clean).searchParams].sort()
      );
    }
  );

  test("HAWK header covers the params", async () => {
    const auth: HoppRESTAuth = {
      authType: "hawk",
      authActive: true,
      authId: "id",
      authKey: "key",
      algorithm: "sha256",
      includePayloadHash: false,
      nonce: "nonce",
      timestamp: "1700000000",
    };

    const fromParams = await runPreRequest(
      URL_WITHOUT_QUERY,
      [PAGE_PARAM],
      auth
    );
    const fromURL = await runPreRequest(URL_WITH_QUERY, [], auth);

    expect(getHeader(fromParams, "Authorization")).toBe(
      getHeader(fromURL, "Authorization")
    );
  });

  test("Digest challenge and header use the URL with params", async () => {
    const challenge = vi.spyOn(axios, "request").mockResolvedValue({
      status: 401,
      headers: {
        "www-authenticate": 'Digest realm="test", nonce="abc", qop="auth"',
      },
    });

    const result = await runPreRequest(URL_WITHOUT_QUERY, [PAGE_PARAM], {
      authType: "digest",
      authActive: true,
      username: "user",
      password: "passwd",
      realm: "",
      nonce: "",
      algorithm: "MD5",
      qop: "auth",
      nc: "",
      cnonce: "",
      opaque: "",
      disableRetry: false,
    });

    expect(challenge).toHaveBeenCalledWith(
      expect.objectContaining({ url: URL_WITH_QUERY })
    );
    expect(getHeader(result, "Authorization")).toContain('uri="/api?page=2"');
  });

  test("signs the same generated values that the endpoint is sent with", async () => {
    const challenge = vi.spyOn(axios, "request").mockResolvedValue({
      status: 401,
      headers: {
        "www-authenticate": 'Digest realm="test", nonce="abc", qop="auth"',
      },
    });

    const result = await runPreRequest(`${URL_WITHOUT_QUERY}/<<$guid>>`, [], {
      authType: "digest",
      authActive: true,
      username: "user",
      password: "passwd",
      realm: "",
      nonce: "",
      algorithm: "MD5",
      qop: "auth",
      nc: "",
      cnonce: "",
      opaque: "",
      disableRetry: false,
    });

    expect(challenge).toHaveBeenCalledWith(
      expect.objectContaining({ url: result.effectiveFinalURL })
    );
  });
});
