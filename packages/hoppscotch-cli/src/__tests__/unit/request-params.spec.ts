import { makeRESTRequest } from "@hoppscotch/data";
import axios from "axios";
import { describe, expect, test } from "vitest";

import { EffectiveHoppRESTRequest } from "../../interfaces/request";
import { createRequest } from "../../utils/request";

const param = (key: string, value: string, active = true) => ({
  key,
  value,
  active,
  description: "",
});

const getSentURL = (
  params: ReturnType<typeof param>[],
  url = "https://example.com/api"
) => {
  const request: EffectiveHoppRESTRequest = {
    ...makeRESTRequest({
      name: "request",
      method: "GET",
      endpoint: url,
      params,
      headers: [],
      preRequestScript: "",
      testScript: "",
      auth: { authActive: false, authType: "none" },
      body: { contentType: null, body: null },
      requestVariables: [],
      description: null,
      responses: {},
    }),
    effectiveFinalURL: url,
    effectiveFinalParams: params,
    effectiveFinalHeaders: [],
    effectiveFinalBody: null,
  };

  return axios.getUri(createRequest(request));
};

describe("createRequest - params", () => {
  test("sends every entry of a repeated key, in order", () => {
    expect(getSentURL([param("tag", "a"), param("tag", "b")])).toBe(
      "https://example.com/api?tag=a&tag=b"
    );
  });

  test("leaves out inactive entries and empty keys", () => {
    expect(
      getSentURL([
        param("tag", "a"),
        param("tag", "b", false),
        param("", "c"),
        param("page", ""),
      ])
    ).toBe("https://example.com/api?tag=a&page=");
  });

  test("keeps brackets in the key and encodes values as axios does", () => {
    const params = [param("ids[]", "1 2"), param("ids[]", "a&b:c")];

    expect(getSentURL(params)).toBe(
      "https://example.com/api?ids%5B%5D=1+2&ids%5B%5D=a%26b:c"
    );
  });

  test("adds to a query already present in the endpoint", () => {
    expect(
      getSentURL([param("tag", "b")], "https://example.com/api?tag=a")
    ).toBe("https://example.com/api?tag=a&tag=b");
  });
});
