import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import axios from "axios";
import { describe, expect, test } from "vitest";
import {
  calculateHawkHeader,
  Environment,
  HoppRESTRequest,
} from "@hoppscotch/data";
import * as E from "fp-ts/Either";

import { getEffectiveRESTRequest } from "../../utils/pre-request";
import { createRequest } from "../../utils/request";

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
    {
      key: "EMPTY",
      initialValue: "",
      currentValue: "",
      secret: false,
    },
  ],
};

describe("HAWK auth payload hash in getEffectiveRESTRequest", () => {
  test.each([
    "text/plain",
    "application/json",
    "multipart/form-data",
    "application/octet-stream",
  ] as const)(
    "hashes the bytes received by the server for %s",
    async (type) => {
      const server = createServer(async (req, res) => {
        const mime = req.headers["content-type"]!.split(";")[0];
        const hash = createHash("sha256").update(`hawk.1.payload\n${mime}\n`);
        for await (const chunk of req) hash.update(chunk);
        res.end(hash.update("\n").digest("base64"));
      });
      server.listen(0, "127.0.0.1");
      try {
        await once(server, "listening");
        const address = server.address();
        if (!address || typeof address === "string") throw new Error("No port");
        const req = makeRequest(
          true,
          '{\r\n  "name": "alice"\r\n}',
          "text/plain"
        );
        req.endpoint = `http://127.0.0.1:${address.port}/`;
        if (type === "application/octet-stream") {
          req.body = {
            contentType: type,
            body: new File([new Uint8Array([0, 255, 13, 10])], "bytes.bin"),
          };
        } else if (type === "multipart/form-data") {
          req.body = {
            contentType: type,
            body: [
              {
                key: "name",
                value: "alice",
                active: true,
                isFile: false,
                contentType: null,
                description: "",
              },
            ],
          };
        } else {
          req.headers = [
            { key: "Content-Type", value: type, active: true, description: "" },
          ];
        }
        const result = await getEffectiveRESTRequest(req, env);
        if (E.isLeft(result)) throw new Error(result.left.message);
        const config = createRequest(result.right.effectiveRequest);
        const response = await axios({ ...config, proxy: false });
        expect(config.headers?.Authorization).toContain(
          `hash="${response.data}"`
        );
      } finally {
        server.close();
      }
    }
  );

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

  test("uses the last active explicit Content-Type header override when hashing payload", async () => {
    const req = makeRequest(true, '{"name":"<<USER>>"}', "application/json");
    req.headers = [
      {
        active: true,
        key: "Content-Type",
        value: "text/plain",
        description: "",
      },
      {
        active: true,
        key: "Content-Type",
        value: "application/vnd.api+json",
        description: "",
      },
      {
        active: false,
        key: "Content-Type",
        value: "application/xml",
        description: "",
      },
    ];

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
      contentType:
        "application/vnd.api+json" as HoppRESTRequest["body"]["contentType"],
      payload: '{"name":"alice"}',
      includePayloadHash: true,
      nonce: "j4h3g2",
      timestamp: 1353832234,
    });

    expect(authHeader?.value).toBe(expectedHeader);
  });

  test("hashes plain-text body matching calculateHawkHeader", async () => {
    const req = makeRequest(true, "hello <<USER>>", "text/plain");

    const result = await getEffectiveRESTRequest(req, env);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const authHeader = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h) => h.key === "Authorization"
    );
    const expectedHeader = await calculateHawkHeader({
      url: "https://example.com/api/items",
      method: "POST",
      id: "dh37fgj492je",
      key: "werxhqb98rpaxn39848xrunpaw3489ruxnpa98w4rxn",
      algorithm: "sha256",
      contentType: "text/plain",
      payload: "hello alice",
      includePayloadHash: true,
      nonce: "j4h3g2",
      timestamp: 1353832234,
    });

    expect(authHeader?.value).toBe(expectedHeader);
  });

  test("preserves an intentionally empty resolved body in createRequest so sent body matches HAWK hash", async () => {
    const req = makeRequest(true, "<<EMPTY>>", "text/plain");

    const result = await getEffectiveRESTRequest(req, env);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const requestConfig = createRequest(result.right.effectiveRequest);
    expect(Buffer.byteLength(requestConfig.data)).toBe(0);

    const authHeader = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h) => h.key === "Authorization"
    );
    const emptyHash = createHash("sha256")
      .update("hawk.1.payload\ntext/plain\n\n")
      .digest("base64");
    expect(authHeader?.value).toContain(`hash="${emptyHash}"`);
  });

  test("preserves null resolved body when contentType is null so createRequest matches HAWK", async () => {
    const req = makeRequest(true, "<<UNRESOLVED>>", null);

    const result = await getEffectiveRESTRequest(req, env);
    expect(E.isRight(result)).toBe(true);
    if (!E.isRight(result)) return;

    const requestConfig = createRequest(result.right.effectiveRequest);
    expect(result.right.effectiveRequest.effectiveFinalBody).toBeNull();
    expect(requestConfig.data).toBeNull();

    const authHeader = result.right.effectiveRequest.effectiveFinalHeaders.find(
      (h) => h.key === "Authorization"
    );
    expect(authHeader?.value).not.toContain('hash="');
  });

  test("falls back to req.body.body in createRequest when effectiveFinalBody is unresolved (undefined)", () => {
    const req = makeRequest(false, '{"name":"fallback"}', "application/json");
    const requestConfig = createRequest({
      ...req,
      effectiveFinalURL: req.endpoint,
      effectiveFinalHeaders: [],
      effectiveFinalParams: [],
      effectiveFinalBody: undefined,
    });
    expect(requestConfig.data).toBe('{"name":"fallback"}');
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
