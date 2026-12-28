import { Environment, makeRESTRequest } from "@hoppscotch/data";
import * as E from "fp-ts/Either";
import { describe, expect, test } from "vitest";

import { getEffectiveRESTRequest } from "../../utils/pre-request";

const getSentBody = async (
  body: string,
  variables: Environment["variables"] = []
) => {
  const request = makeRESTRequest({
    name: "request",
    method: "POST",
    endpoint: "https://example.com",
    params: [],
    headers: [],
    preRequestScript: "",
    testScript: "",
    auth: { authActive: false, authType: "none" },
    body: { contentType: "application/x-www-form-urlencoded", body },
    requestVariables: [],
    description: null,
    responses: {},
  });

  const result = await getEffectiveRESTRequest(request, {
    id: "env",
    v: 2,
    name: "env",
    variables,
  });

  if (E.isLeft(result)) {
    throw new Error(JSON.stringify(result.left));
  }

  return result.right.effectiveRequest.effectiveFinalBody;
};

const variable = (key: string, value: string) => ({
  key,
  initialValue: value,
  currentValue: value,
  secret: false,
});

describe("getEffectiveRESTRequest - x-www-form-urlencoded body", () => {
  test("keeps every value of a repeated key, in order", async () => {
    await expect(getSentBody("tag: a\ntag: b\nname: c")).resolves.toBe(
      "tag=a&tag=b&name=c"
    );
  });

  test("keeps both values when a key repeats after templating", async () => {
    await expect(
      getSentBody("tag: a\n<<KEY>>: <<VALUE>>", [
        variable("KEY", "tag"),
        variable("VALUE", "b"),
      ])
    ).resolves.toBe("tag=a&tag=b");
  });

  test("encodes each pair and leaves out disabled fields", async () => {
    await expect(
      getSentBody("tag: a&b\n# tag: hidden\ntag: c d")
    ).resolves.toBe("tag=a%26b&tag=c%20d");
  });
});
