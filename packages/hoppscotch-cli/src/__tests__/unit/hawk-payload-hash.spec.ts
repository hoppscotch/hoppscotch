import {
  Environment,
  getDefaultRESTRequest,
  HoppRESTRequest,
} from "@hoppscotch/data";
import { createHash } from "crypto";
import * as E from "fp-ts/Either";
import { describe, expect, test } from "vitest";

import { getEffectiveRESTRequest } from "../../utils/pre-request";

const ENV: Environment = {
  v: 2,
  id: "env",
  name: "Env",
  variables: [
    {
      key: "NAME",
      initialValue: "alice",
      currentValue: "alice",
      secret: false,
    },
  ],
};

const getAuthHeader = async (
  body: HoppRESTRequest["body"],
  includePayloadHash = true,
  headers: HoppRESTRequest["headers"] = []
) => {
  const result = await getEffectiveRESTRequest(
    {
      ...getDefaultRESTRequest(),
      method: "POST",
      endpoint: "https://example.com/submit",
      body,
      headers,
      auth: {
        authType: "hawk",
        authActive: true,
        authId: "id",
        authKey: "key",
        algorithm: "sha256",
        includePayloadHash,
      },
    },
    ENV
  );

  if (E.isLeft(result)) {
    throw new Error(JSON.stringify(result.left));
  }

  return result.right.effectiveRequest.effectiveFinalHeaders.find(
    ({ key }) => key === "Authorization"
  )?.value;
};

const hashOf = (contentType: string, payload: string) =>
  createHash("sha256")
    .update(`hawk.1.payload\n${contentType}\n${payload}\n`)
    .digest("base64");

describe("getEffectiveRESTRequest - HAWK payload hash", () => {
  test("Hashes the body with variables resolved when enabled", async () => {
    const header = await getAuthHeader({
      contentType: "application/json",
      body: '{"name":"<<NAME>>"}',
    });

    expect(header).toContain(
      `hash="${hashOf("application/json", '{"name":"alice"}')}"`
    );
  });

  test("Hashes URL-encoded bodies as they are sent", async () => {
    const header = await getAuthHeader({
      contentType: "application/x-www-form-urlencoded",
      body: "name: <<NAME>>\ncity: a b",
    });

    expect(header).toContain(
      `hash="${hashOf("application/x-www-form-urlencoded", "name=alice&city=a%20b")}"`
    );
  });

  test("Hashes with the media type of an overriding Content-Type header", async () => {
    const header = await getAuthHeader(
      { contentType: "application/json", body: '{"name":"alice"}' },
      true,
      [
        {
          key: "content-type",
          value: "Application/vnd.api+json; charset=utf-8",
          active: true,
          description: "",
        },
      ]
    );

    expect(header).toContain(
      `hash="${hashOf("application/vnd.api+json", '{"name":"alice"}')}"`
    );
  });

  test("Sends no hash when it is disabled", async () => {
    const header = await getAuthHeader(
      { contentType: "application/json", body: '{"name":"alice"}' },
      false
    );

    expect(header).toMatch(/^Hawk /);
    expect(header).not.toContain("hash=");
  });

  test("Sends no hash for multipart bodies", async () => {
    const header = await getAuthHeader({
      contentType: "multipart/form-data",
      body: [{ key: "name", value: "alice", active: true, isFile: false }],
    });

    expect(header).toMatch(/^Hawk /);
    expect(header).not.toContain("hash=");
  });
});
