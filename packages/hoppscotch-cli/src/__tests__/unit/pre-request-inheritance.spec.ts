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
      endpoint: "<<REQUEST_BASE>>/after-clear",
      preRequestScript: `
        pw.env.set("REQUEST_SCOPED", pw.env.resolve("<<REQUEST_BASE>>/users"));
        pw.env.set(
          "COLLECTION_SCOPED",
          pw.env.resolve("<<COLLECTION_BASE>>/admin")
        );
        pw.env.set(
          "EMPTY_COLLECTION_MASKS_ENV",
          pw.env.resolve("<<EMPTY_COLLECTION_KEY>>/fallback")
        );
        pw.env.set(
          "INACTIVE_REQUEST_FALLS_THROUGH",
          pw.env.resolve("<<INACTIVE_REQUEST_KEY>>/status")
        );
        pw.env.set("TEMPLATE", "<<REQUEST_BASE>>/nested");
        pw.env.set("NESTED_RESOLVED", pw.env.getResolve("TEMPLATE"));
        pw.env.set(
          "SHARED_COLLECTION_FALLBACK",
          pw.env.resolve("<<SHARED_KEY>>/shared")
        );
        pw.env.set(
          "ACTIVE_SOURCE_NESTED",
          pw.env.getResolve("ACTIVE_TEMPLATE", { source: "active" })
        );
        hopp.request.variables.set("LATE_BASE", "https://late.example.com");
        pw.env.set("LATE_SCOPED", pw.env.resolve("<<LATE_BASE>>/late"));
        hopp.request.variables.set("REQUEST_BASE", "");
        pw.env.set(
          "CLEARED_REQUEST_FALLS_THROUGH",
          pw.env.resolve("<<REQUEST_BASE>>/after-clear")
        );
      `,
      requestVariables: [
        {
          key: "REQUEST_BASE",
          value: "https://request.example.com",
          active: true,
        },
        {
          key: "INACTIVE_REQUEST_KEY",
          value: "https://inactive.example.com",
          active: false,
        },
        {
          key: "SHARED_KEY",
          value: "https://inactive-request.example.com",
          active: false,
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
          {
            key: "INACTIVE_REQUEST_KEY",
            initialValue: "https://environment-inactive.example.com",
            currentValue: "https://environment-inactive.example.com",
            secret: false,
          },
          {
            key: "ACTIVE_TEMPLATE",
            initialValue: "<<REQUEST_BASE>>/from-active",
            currentValue: "<<REQUEST_BASE>>/from-active",
            secret: false,
          },
          {
            key: "REQUEST_BASE",
            initialValue: "https://environment-base.example.com",
            currentValue: "https://environment-base.example.com",
            secret: false,
          },
          {
            key: "SHARED_KEY",
            initialValue: "https://environment-shared.example.com",
            currentValue: "https://environment-shared.example.com",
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
          key: "REQUEST_BASE",
          initialValue: "https://collection-base.example.com",
          currentValue: "https://collection-base.example.com",
          secret: false,
        },
        {
          key: "EMPTY_COLLECTION_KEY",
          initialValue: "",
          currentValue: "",
          secret: false,
        },
        {
          key: "SHARED_KEY",
          initialValue: "https://collection-shared.example.com",
          currentValue: "https://collection-shared.example.com",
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
      // A collection variable masks the environment entry even when it is
      // empty, which is how getResolvedVariables builds the request.
      expect(envValue("EMPTY_COLLECTION_MASKS_ENV")).toBe("/fallback");
      // An inactive request variable does not mask the environment entry.
      expect(envValue("INACTIVE_REQUEST_FALLS_THROUGH")).toBe(
        "https://environment-inactive.example.com/status"
      );
      // Nested templates in getResolve use the same scoped variables.
      expect(envValue("NESTED_RESOLVED")).toBe(
        "https://request.example.com/nested"
      );
      // A collection variable that shares a key with an inactive request
      // variable still resolves, as it does for the request.
      expect(envValue("SHARED_COLLECTION_FALLBACK")).toBe(
        "https://collection-shared.example.com/shared"
      );
      // A source-restricted lookup still resolves nested scoped templates.
      expect(envValue("ACTIVE_SOURCE_NESTED")).toBe(
        "https://request.example.com/from-active"
      );
      // A request variable set by the script is visible to later resolutions.
      expect(envValue("LATE_SCOPED")).toBe("https://late.example.com/late");
      // Clearing it drops the request value, so resolution falls back to the
      // collection entry before the environment, which is what the request
      // sent with these variables resolves to.
      expect(envValue("CLEARED_REQUEST_FALLS_THROUGH")).toBe(
        "https://collection-base.example.com/after-clear"
      );
      expect(result.right.effectiveRequest.effectiveFinalURL).toBe(
        "https://collection-base.example.com/after-clear"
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
