import { createHmac } from "crypto";
import { IncomingMessage, Server, ServerResponse, createServer } from "http";
import { AddressInfo } from "net";
import { AwsV4Signer } from "aws4fetch";
import * as E from "fp-ts/Either";
import { md5 } from "js-md5";
import { afterEach, describe, expect, test } from "vitest";
import {
  Environment,
  HoppRESTRequest,
  makeRESTRequest,
} from "@hoppscotch/data";

import { getEffectiveRESTRequest } from "../../utils/pre-request";
import { createRequest, requestRunner } from "../../utils/request";

const EMPTY_ENV: Environment = {
  v: 2,
  id: "env",
  name: "env",
  variables: [],
};

const AWS_ACCESS_KEY_ID = "AKIAIOSFODNN7EXAMPLE";
const AWS_SECRET_ACCESS_KEY = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
const AWS_REGION = "us-east-1";
const AWS_SERVICE = "execute-api";

const sendResult = (res: ServerResponse, ok: boolean) => {
  res.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
  res.end(JSON.stringify({ ok }));
};

type RequestHandler = (
  req: IncomingMessage,
  res: ServerResponse
) => void | Promise<void>;

const servers: Server[] = [];

const startServer = async (handler: RequestHandler) => {
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      void Promise.resolve(handler(req, res));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    port,
    baseUrl: `http://127.0.0.1:${port}`,
  };
};

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        })
    )
  );
});

const makeRequest = (
  overrides: Partial<Omit<HoppRESTRequest, "v">>
): HoppRESTRequest =>
  makeRESTRequest({
    name: "signed request",
    method: "GET",
    endpoint: "http://127.0.0.1",
    params: [],
    headers: [],
    preRequestScript: "",
    testScript: "",
    auth: { authType: "none", authActive: false },
    body: { contentType: null, body: null },
    requestVariables: [],
    description: null,
    responses: {},
    ...overrides,
  });

const execute = async (
  request: HoppRESTRequest,
  env: Environment = EMPTY_ENV
) => {
  const effective = await getEffectiveRESTRequest(request, env);
  if (E.isLeft(effective)) {
    throw new Error("could not build the effective request");
  }

  const config = createRequest(effective.right.effectiveRequest);
  const result = await requestRunner(config)();
  if (E.isLeft(result)) {
    throw new Error("the request could not be sent");
  }

  return {
    effectiveRequest: effective.right.effectiveRequest,
    response: result.right,
  };
};

const parseQuotedFields = (header: string): Record<string, string> =>
  Object.fromEntries(
    [...header.matchAll(/(\w+)="([^"]*)"/g)].map((match) => [
      match[1],
      match[2],
    ])
  );

describe("auth signing with query parameters", () => {
  test("digest signs the URL that is sent", async () => {
    const realm = "test-realm";
    const nonce = "test-nonce";
    const username = "digest-user";
    const password = "digest-pass";

    const receivedUrls: string[] = [];
    let verificationError: string | null = null;

    const { baseUrl } = await startServer((req, res) => {
      const url = req.url ?? "";
      receivedUrls.push(url);

      const header = req.headers.authorization;
      if (!header) {
        res.writeHead(401, {
          "WWW-Authenticate": `Digest realm="${realm}", nonce="${nonce}", qop="auth", algorithm="MD5"`,
        });
        res.end();
        return;
      }

      const fields = parseQuotedFields(header);
      const nc = header.match(/nc=([^,\s]+)/)?.[1] ?? "";
      const qop = header.match(/qop=([^,\s]+)/)?.[1] ?? "";
      const ha1 = md5(`${username}:${realm}:${password}`);
      const ha2 = md5(`GET:${fields.uri}`);
      const expectedResponse = md5(
        `${ha1}:${nonce}:${nc}:${fields.cnonce}:${qop}:${ha2}`
      );

      if (fields.uri !== url) {
        verificationError = `uri "${fields.uri}" does not match "${url}"`;
      } else if (fields.response !== expectedResponse) {
        verificationError = "digest response does not match the request";
      }

      sendResult(res, verificationError === null);
    });

    const env: Environment = {
      v: 2,
      id: "env",
      name: "env",
      variables: [
        { key: "PAGE", initialValue: "2", currentValue: "2", secret: false },
      ],
    };

    const request = makeRequest({
      endpoint: `${baseUrl}/digest?inline=1`,
      params: [
        { key: "page", value: "<<PAGE>>", active: true, description: "" },
      ],
      auth: {
        authType: "digest",
        authActive: true,
        username,
        password,
        realm: "",
        nonce: "",
        algorithm: "MD5",
        qop: "auth",
        nc: "",
        cnonce: "",
        opaque: "",
        disableRetry: false,
      },
    });

    const { response } = await execute(request, env);

    expect(verificationError).toBeNull();
    expect(response.status).toBe(200);
    expect(receivedUrls).toEqual([
      "/digest?inline=1&page=2",
      "/digest?inline=1&page=2",
    ]);
  });

  test("hawk signs the URL that is sent", async () => {
    const hawkId = "hawk-id";
    const hawkKey = "hawk-key";
    const nonce = "hawk-nonce";
    const timestamp = 1700000000;

    let receivedUrl = "";
    let verificationError: string | null = null;

    const { port, baseUrl } = await startServer((req, res) => {
      receivedUrl = req.url ?? "";

      const fields = parseQuotedFields(req.headers.authorization ?? "");
      const macBase = `hawk.1.header\n${timestamp}\n${nonce}\nGET\n${receivedUrl}\n127.0.0.1\n${port}\n\n\n`;
      const expectedMac = createHmac("sha256", hawkKey)
        .update(macBase)
        .digest("base64");

      if (fields.id !== hawkId) {
        verificationError = "unexpected hawk id";
      } else if (fields.mac !== expectedMac) {
        verificationError = "hawk mac does not match the request URL";
      }

      sendResult(res, verificationError === null);
    });

    const request = makeRequest({
      endpoint: `${baseUrl}/hawk`,
      params: [{ key: "page", value: "2", active: true, description: "" }],
      auth: {
        authType: "hawk",
        authActive: true,
        authId: hawkId,
        authKey: hawkKey,
        algorithm: "sha256",
        includePayloadHash: false,
        nonce,
        timestamp: String(timestamp),
      },
    });

    const { response } = await execute(request);

    expect(verificationError).toBeNull();
    expect(response.status).toBe(200);
    expect(receivedUrl).toBe("/hawk?page=2");
  });

  test("aws signature headers sign the URL that is sent", async () => {
    let receivedUrl = "";
    let verificationError: string | null = null;

    const { port, baseUrl } = await startServer(async (req, res) => {
      receivedUrl = req.url ?? "";

      const authorization = req.headers.authorization;
      const datetime = req.headers["x-amz-date"];

      if (!authorization || typeof datetime !== "string") {
        verificationError = "missing AWS signature headers";
      } else {
        const signedHeaders =
          authorization.match(/SignedHeaders=([^,\s]+)/)?.[1]?.split(";") ?? [];
        const headers: Record<string, string> = {};
        for (const name of signedHeaders) {
          if (name === "host") continue;
          const value = req.headers[name];
          if (typeof value === "string") {
            headers[name] = value;
          }
        }

        const signer = new AwsV4Signer({
          method: "GET",
          url: `http://127.0.0.1:${port}${receivedUrl}`,
          datetime,
          accessKeyId: AWS_ACCESS_KEY_ID,
          secretAccessKey: AWS_SECRET_ACCESS_KEY,
          region: AWS_REGION,
          service: AWS_SERVICE,
          headers,
          allHeaders: true,
        });
        const expected = await signer.sign();

        if (expected.headers.get("authorization") !== authorization) {
          verificationError = "authorization does not match the sent URL";
        }
      }

      sendResult(res, verificationError === null);
    });

    const request = makeRequest({
      endpoint: `${baseUrl}/aws?inline=1`,
      params: [{ key: "page", value: "2", active: true, description: "" }],
      auth: {
        authType: "aws-signature",
        authActive: true,
        accessKey: AWS_ACCESS_KEY_ID,
        secretKey: AWS_SECRET_ACCESS_KEY,
        region: AWS_REGION,
        serviceName: AWS_SERVICE,
        addTo: "HEADERS",
      },
    });

    const { response } = await execute(request);

    expect(verificationError).toBeNull();
    expect(response.status).toBe(200);
    expect(receivedUrl).toBe("/aws?inline=1&page=2");
  });

  test("aws signature query params sign the URL that is sent", async () => {
    let receivedUrl = "";
    let verificationError: string | null = null;

    const { port, baseUrl } = await startServer(async (req, res) => {
      receivedUrl = req.url ?? "";
      const sentUrl = new URL(receivedUrl, `http://127.0.0.1:${port}`);

      const signature = sentUrl.searchParams.get("X-Amz-Signature");
      const datetime = sentUrl.searchParams.get("X-Amz-Date");

      if (sentUrl.searchParams.getAll("inline").length !== 1) {
        verificationError = "inline query param was duplicated";
      } else if (sentUrl.searchParams.getAll("page").length !== 1) {
        verificationError = "Parameters-tab param was duplicated";
      } else if (!signature || !datetime) {
        verificationError = "missing AWS signature query params";
      } else {
        const unsignedUrl = new URL(sentUrl.toString());
        unsignedUrl.searchParams.delete("X-Amz-Signature");

        const signer = new AwsV4Signer({
          method: "GET",
          url: unsignedUrl.toString(),
          datetime,
          signQuery: true,
          accessKeyId: AWS_ACCESS_KEY_ID,
          secretAccessKey: AWS_SECRET_ACCESS_KEY,
          region: AWS_REGION,
          service: AWS_SERVICE,
        });
        const expected = await signer.sign();

        if (expected.url.searchParams.get("X-Amz-Signature") !== signature) {
          verificationError = "signature does not match the sent URL";
        } else if (
          expected.url.toString() !== `http://127.0.0.1:${port}${receivedUrl}`
        ) {
          verificationError = "sent URL differs from the signed URL";
        }
      }

      sendResult(res, verificationError === null);
    });

    const request = makeRequest({
      endpoint: `${baseUrl}/aws?inline=1`,
      params: [
        { key: "page", value: "2", active: true, description: "" },
        { key: "q", value: "hello world", active: true, description: "" },
      ],
      auth: {
        authType: "aws-signature",
        authActive: true,
        accessKey: AWS_ACCESS_KEY_ID,
        secretKey: AWS_SECRET_ACCESS_KEY,
        region: AWS_REGION,
        serviceName: AWS_SERVICE,
        addTo: "QUERY_PARAMS",
      },
    });

    const { response } = await execute(request);

    expect(verificationError).toBeNull();
    expect(response.status).toBe(200);
  });
});
