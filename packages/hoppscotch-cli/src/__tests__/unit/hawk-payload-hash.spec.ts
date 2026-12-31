import { describe, expect, test } from "vitest";
import {
  calculateHawkHeader,
  Environment,
  HoppRESTRequest,
} from "@hoppscotch/data";
import * as E from "fp-ts/Either";

import { getEffectiveRESTRequest } from "../../utils/pre-request";

const makeRequest = (
  includePayloadHash: boolean,
  body: string | null = '{"name":"alice"}',
  contentType: HoppRESTRequest["body"]["contentType"] = "application/json"
): HoppRESTRequest =>
  ({
    v: "12",
    name: "HAWK payload hash test",
    method: "POST",
    endpoint: "https://example.com/api/items",
    params: [],
    headers: [],
    preRequestScript: "",
    testScript: "",
    auth: {
      authType: "hawk",
      authActive: true,
      authId: "dh37fgj492je",
      authKey: "werxhqb98rpaxn39848xrunpaw3489ruxnpa98w4rxn",
      algorithm: "sha256",
      includePayloadHash,
      nonce: "j4h3g2",
      timestamp: "1353832234",
    },
    body: {
      contentType,
      body,
    },
    requestVariables: [],
    responses: {},
  }) as unknown as HoppRESTRequest;

const env: Environment = {
  v: 2,
  id: "env",
  name: "env",
  variables: [
    {
      key: "USER",
      initialValue: "alice",
      currentValue: "alice",
      secret: false,
    },
  ],
};

describe("HAWK auth payload hash in getEffectiveRESTRequest", () => {
  test("includes payload hash matching calculateHawkHeader when includePayloadHash is true", async () => {
    const req = makeRequest(true, '{"name":"<<USER>>"}', "application/json");

    const result = await getEffectiveRESTRequest(req, env);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const authHeader = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h) => h.key === "Authorization"
    );
    expect(authHeader).toBeDefined();

    const expectedHeader = await calculateHawkHeader({
      url: "https://example.com/api/items",
      method: "POST",
      id: "dh37fgj492je",
      key: "werxhqb98rpaxn39848xrunpaw3489ruxnpa98w4rxn",
      algorithm: "sha256",
      contentType: "application/json",
      payload: '{"name":"alice"}',
      includePayloadHash: true,
      nonce: "j4h3g2",
      timestamp: 1353832234,
    });

    expect(authHeader?.value).toContain('hash="');
    expect(authHeader?.value).toBe(expectedHeader);
  });

  test("omits payload hash when includePayloadHash is false", async () => {
    const req = makeRequest(false, '{"name":"alice"}', "application/json");

    const result = await getEffectiveRESTRequest(req, env);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const authHeader = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h) => h.key === "Authorization"
    );
    expect(authHeader).toBeDefined();
    expect(authHeader?.value).not.toContain('hash="');
  });
});
