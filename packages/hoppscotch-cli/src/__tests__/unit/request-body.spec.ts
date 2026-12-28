import { ValidContentTypes, makeRESTRequest } from "@hoppscotch/data";
import { describe, expect, test } from "vitest";

import { EffectiveHoppRESTRequest } from "../../interfaces/request";
import { createRequest } from "../../utils/request";

const getSentData = (
  contentType: ValidContentTypes,
  body: string,
  effectiveFinalBody: string | null
) => {
  const request: EffectiveHoppRESTRequest = {
    ...makeRESTRequest({
      name: "request",
      method: "POST",
      endpoint: "https://example.com",
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      auth: { authActive: false, authType: "none" },
      body: { contentType, body } as EffectiveHoppRESTRequest["body"],
      requestVariables: [],
      description: null,
      responses: {},
    }),
    effectiveFinalURL: "https://example.com",
    effectiveFinalParams: [],
    effectiveFinalHeaders: [],
    effectiveFinalBody,
  };

  return createRequest(request).data;
};

describe("createRequest - empty body", () => {
  test("does not send the raw text of a form with only disabled fields", () => {
    expect(
      getSentData(
        "application/x-www-form-urlencoded",
        "# secret: old-password",
        ""
      )
    ).toBe("");
  });

  test("does not send a variable name when it resolves to nothing", () => {
    expect(getSentData("text/plain", "<<body>>", "")).toBe("");
  });

  test("sends no data when there is no final body", () => {
    expect(getSentData("application/json", "", null)).toBeUndefined();
  });
});
