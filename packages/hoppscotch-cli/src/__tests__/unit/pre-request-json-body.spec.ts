import { Environment, HoppRESTRequest } from "@hoppscotch/data";
import * as E from "fp-ts/Either";
import { describe, expect, test } from "vitest";

import { getEffectiveRESTRequest } from "../../utils/pre-request";

const env = {
  v: 2,
  id: "env",
  name: "env",
  variables: [
    {
      key: "ID",
      initialValue: "12345678901234567890",
      currentValue: "12345678901234567890",
      secret: false,
    },
  ],
} as Environment;

const requestWithBody = (
  body: string,
  contentType = "application/json"
): HoppRESTRequest =>
  ({
    v: "1",
    name: "JSON body",
    method: "POST",
    endpoint: "https://example.com",
    params: [],
    headers: [],
    requestVariables: [],
    preRequestScript: "",
    testScript: "",
    auth: { authActive: false, authType: "none" },
    body: { contentType, body },
  }) as unknown as HoppRESTRequest;

const finalBody = async (request: HoppRESTRequest) => {
  const result = await getEffectiveRESTRequest(request, env);
  if (E.isLeft(result)) throw new Error(result.left.code);
  return result.right.effectiveRequest.effectiveFinalBody;
};

describe("JSON request bodies", () => {
  test.each(["application/json", "application/vnd.api+json"])(
    "keeps number literals as written for %s",
    async (contentType) => {
      const body = `{
        // comment
        "id": 12345678901234567890,
        "price": 1.50,
        "rate": 1.0E+2,
      }`;

      expect(await finalBody(requestWithBody(body, contentType))).toBe(
        '{"id":12345678901234567890,"price":1.50,"rate":1.0E+2}'
      );
    }
  );

  test("keeps a large number that comes from an environment variable", async () => {
    expect(await finalBody(requestWithBody('{"id": <<ID>>}'))).toBe(
      '{"id":12345678901234567890}'
    );
  });

  test("still rejects a body that is not valid JSON", async () => {
    const result = await getEffectiveRESTRequest(
      requestWithBody('{"a": 1.}'),
      env
    );

    expect(result).toMatchObject(E.left({ code: "PARSING_ERROR" }));
  });
});
