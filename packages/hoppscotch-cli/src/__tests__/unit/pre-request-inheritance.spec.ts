import { describe, expect, test } from "vitest";
import { makeRESTRequest } from "@hoppscotch/data";
import * as E from "fp-ts/Either";

import { preRequestScriptRunner } from "../../utils/pre-request";
import { HoppEnvs } from "../../types/request";

const SAMPLE_ENVS: HoppEnvs = {
  global: [],
  selected: [],
};

const SAMPLE_REQUEST = makeRESTRequest({
  name: "request",
  method: "GET",
  endpoint: "https://example.com",
  params: [],
  headers: [],
  preRequestScript: "",
  testScript: "",
  auth: { authActive: false, authType: "none" },
  body: {
    contentType: null,
    body: null,
  },
  requestVariables: [],
  description: null,
  responses: {},
});

describe("preRequestScriptRunner - inheritance", () => {
  test("Inherited scripts execute in root → parent → request order", async () => {
    const rootScript = `pw.env.set("ORDER", "root");`;
    const parentScript = `
      const prev = pw.env.get("ORDER");
      pw.env.set("ORDER", prev + ",parent");
    `;
    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      preRequestScript: `
        const prev = pw.env.get("ORDER");
        pw.env.set("ORDER", prev + ",request");
      `,
    });

    const result = await preRequestScriptRunner(
      request,
      SAMPLE_ENVS,
      false,
      undefined,
      [rootScript, parentScript]
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      const orderVar = result.right.updatedEnvs.selected.find(
        (v) => v.key === "ORDER"
      );
      expect(orderVar?.currentValue).toBe("root,parent,request");
    }
  });

  test("Inherited scripts set ENVs used in request endpoint resolution", async () => {
    const rootScript = `pw.env.set("ENDPOINT", "https://example.com");`;

    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      endpoint: "<<ENDPOINT>>",
      preRequestScript: "",
    });

    const result = await preRequestScriptRunner(
      request,
      SAMPLE_ENVS,
      false,
      undefined,
      [rootScript]
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      expect(result.right.effectiveRequest.effectiveFinalURL).toBe(
        "https://example.com"
      );
    }
  });

  test("Scripts with same local variable names do not collide (IIFE isolation)", async () => {
    const rootScript = `const x = "root"; pw.env.set("ROOT_VAR", x);`;
    const parentScript = `const x = "parent"; pw.env.set("PARENT_VAR", x);`;

    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      preRequestScript: `const x = "request"; pw.env.set("REQUEST_VAR", x);`,
    });

    const result = await preRequestScriptRunner(
      request,
      SAMPLE_ENVS,
      false,
      undefined,
      [rootScript, parentScript]
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      const envVars = result.right.updatedEnvs.selected;
      expect(envVars.find((v) => v.key === "ROOT_VAR")?.currentValue).toBe(
        "root"
      );
      expect(envVars.find((v) => v.key === "PARENT_VAR")?.currentValue).toBe(
        "parent"
      );
      expect(envVars.find((v) => v.key === "REQUEST_VAR")?.currentValue).toBe(
        "request"
      );
    }
  });

  test("Empty inherited scripts are filtered out gracefully", async () => {
    const validScript = `pw.env.set("ENDPOINT", "https://example.com");`;

    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      endpoint: "<<ENDPOINT>>",
      preRequestScript: "",
    });

    const result = await preRequestScriptRunner(
      request,
      SAMPLE_ENVS,
      false,
      undefined,
      ["", "  ", validScript, "\n"]
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      expect(result.right.effectiveRequest.effectiveFinalURL).toBe(
        "https://example.com"
      );
    }
  });

  test("Works correctly with no inherited scripts (backward compatibility)", async () => {
    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      endpoint: "<<ENDPOINT>>",
      preRequestScript: `pw.env.set("ENDPOINT", "https://example.com");`,
    });

    const result = await preRequestScriptRunner(
      request,
      SAMPLE_ENVS,
      false,
      undefined,
      []
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      expect(result.right.effectiveRequest.effectiveFinalURL).toBe(
        "https://example.com"
      );
    }
  });

  test("Script template resolution uses the same request and collection variables as the request", async () => {
    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      preRequestScript: `
        pw.env.set("REQUEST_SCOPED", pw.env.resolve("<<REQUEST_BASE>>/users"));
        pw.env.set(
          "COLLECTION_SCOPED",
          pw.env.resolve("<<COLLECTION_BASE>>/admin")
        );
        pw.env.set(
          "EMPTY_COLLECTION_FALLTHROUGH",
          pw.env.resolve("<<EMPTY_COLLECTION_KEY>>/fallback")
        );
      `,
      requestVariables: [
        {
          key: "REQUEST_BASE",
          value: "https://request.example.com",
          active: true,
        },
      ],
    });

    const result = await preRequestScriptRunner(
      request,
      {
        global: [],
        selected: [
          {
            key: "EMPTY_COLLECTION_KEY",
            initialValue: "https://environment.example.com",
            currentValue: "https://environment.example.com",
            secret: false,
          },
        ],
      },
      false,
      [
        {
          key: "COLLECTION_BASE",
          initialValue: "https://collection.example.com",
          currentValue: "https://collection.example.com",
          secret: false,
        },
        {
          key: "EMPTY_COLLECTION_KEY",
          initialValue: "",
          currentValue: "",
          secret: false,
        },
      ]
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      const envValue = (key: string) =>
        result.right.updatedEnvs.selected.find((v) => v.key === key)
          ?.currentValue;

      expect(envValue("REQUEST_SCOPED")).toBe(
        "https://request.example.com/users"
      );
      expect(envValue("COLLECTION_SCOPED")).toBe(
        "https://collection.example.com/admin"
      );
      expect(envValue("EMPTY_COLLECTION_FALLTHROUGH")).toBe(
        "https://environment.example.com/fallback"
      );
    }
  });

  // Regression: in the legacy (isolated-vm) sandbox, inherited scripts must
  // execute sequentially in order. Pre-fix combineScriptsWithIIFE emitted an
  // outer detached Promise that script.run did not await; sequential ordering
  // was undefined.
  //
  // Note: the unit test exercises the sequential-ordering path. The
  // post-`await` drop only surfaces with macrotask awaits (setTimeout) or
  // cross-isolate Reference calls returning Promises — neither is exposed
  // through the synchronous `pw.*` surface in node/legacy.ts, so it is not
  // currently user-reachable in the CLI. The web worker path is where the
  // post-`await` drop is user-reachable; covered by the smoke fixture in
  // packages/hoppscotch-cli/src/__tests__/e2e/.
  test("Legacy sandbox executes inherited scripts in order", async () => {
    const rootScript = `pw.env.set("ORDER", "root");`;
    const parentScript = `
      const prev = pw.env.get("ORDER");
      pw.env.set("ORDER", prev + ",parent");
    `;
    const request = makeRESTRequest({
      ...SAMPLE_REQUEST,
      preRequestScript: `
        const prev = pw.env.get("ORDER");
        pw.env.set("ORDER", prev + ",request");
      `,
    });

    const result = await preRequestScriptRunner(
      request,
      SAMPLE_ENVS,
      true,
      undefined,
      [rootScript, parentScript]
    )();

    expect(result).toBeRight();

    if (E.isRight(result)) {
      const orderVar = result.right.updatedEnvs.selected.find(
        (v) => v.key === "ORDER"
      );
      expect(orderVar?.currentValue).toBe("root,parent,request");
    }
  });
});
