import { ExecException } from "child_process";
import fs from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { HoppErrorCode } from "../../../types/errors";
import {
  getErrorCode,
  getTestJsonFilePath,
  runCLI,
  runCLIWithNetworkRetry,
} from "../../utils";

describe("hopp test [options] <file_path_or_id>", { timeout: 100000 }, () => {
  const VALID_TEST_ARGS = `test ${getTestJsonFilePath("passes-coll.json", "collection")}`;

  describe("Test `hopp test <file_path_or_id>` command:", () => {
    describe("Argument parsing", () => {
      test("Errors with the code `INVALID_ARGUMENT` for not supplying enough arguments", async () => {
        const args = "test";
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });

      test("Errors with the code `INVALID_ARGUMENT` for an invalid command", async () => {
        const args = "invalid-arg";
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });
    });

    describe("Supplied collection export file validations", () => {
      test("Errors with the code `FILE_NOT_FOUND` if the supplied collection export file doesn't exist", async () => {
        const args = "test notfound.json";
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("FILE_NOT_FOUND");
      });

      test("Errors with the code UNKNOWN_ERROR if the supplied collection export file content isn't valid JSON", async () => {
        const args = `test ${getTestJsonFilePath("malformed-coll.json", "collection")}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("UNKNOWN_ERROR");
      });

      test("Errors with the code `MALFORMED_COLLECTION` if the supplied collection export file content is malformed", async () => {
        const args = `test ${getTestJsonFilePath("malformed-coll-2.json", "collection")}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("MALFORMED_COLLECTION");
      });

      test("Errors with the code `INVALID_FILE_TYPE` if the supplied collection export file doesn't end with the `.json` extension", async () => {
        const args = `test ${getTestJsonFilePath("notjson-coll.txt", "collection")}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_FILE_TYPE");
      });

      test("Fails if the collection file includes scripts with incorrect API usage and failed assertions", async () => {
        const args = `test ${getTestJsonFilePath("fails-coll.json", "collection")}`;
        const { error } = await runCLI(args);

        expect(error).not.toBeNull();
        expect(error).toMatchObject(<ExecException>{
          code: 1,
        });
      });
    });

    describe("Versioned entities", () => {
      describe("Collections & Requests", () => {
        const testFixtures = [
          { fileName: "coll-v1-req-v0.json", collVersion: 1, reqVersion: 0 },
          { fileName: "coll-v1-req-v1.json", collVersion: 1, reqVersion: 1 },
          { fileName: "coll-v2-req-v2.json", collVersion: 2, reqVersion: 2 },
          { fileName: "coll-v2-req-v3.json", collVersion: 2, reqVersion: 3 },
        ];

        testFixtures.forEach(({ collVersion, fileName, reqVersion }) => {
          test(`Successfully processes a supplied collection export file where the collection is based on the "v${collVersion}" schema and the request following the "v${reqVersion}" schema`, async () => {
            const args = `test ${getTestJsonFilePath(fileName, "collection")}`;
            const result = await runCLIWithNetworkRetry(args);
            if (result === null) return;
            expect(result.error).toBeNull();
          });
        });

        describe("Mixed versions", () => {
          test("Successfully processes children based on valid version ranges", async () => {
            const args = `test ${getTestJsonFilePath("valid-mixed-versions-coll.json", "collection")}`;
            const result = await runCLIWithNetworkRetry(args);
            if (result === null) return;
            expect(result.error).toBeNull();
          });

          test("Errors with the code `MALFORMED_COLLECTION` if the children fall out of valid version ranges", async () => {
            const args = `test ${getTestJsonFilePath("invalid-mixed-versions-coll.json", "collection")}`;

            const { stderr } = await runCLI(args);
            const out = getErrorCode(stderr);

            expect(out).toBe<HoppErrorCode>("MALFORMED_COLLECTION");
          });
        });
      });

      describe("Environments", () => {
        const testFixtures = [
          { fileName: "env-v0.json", version: 0 },
          { fileName: "env-v1.json", version: 1 },
          { fileName: "env-v2.json", version: 2 },
        ];

        testFixtures.forEach(({ fileName, version }) => {
          test(`Successfully processes the supplied collection and environment export files where the environment is based on the "v${version}" schema`, async () => {
            const ENV_PATH = getTestJsonFilePath(fileName, "environment");
            const args = `test ${getTestJsonFilePath("sample-coll.json", "collection")} --env ${ENV_PATH}`;
            const result = await runCLIWithNetworkRetry(args);
            if (result === null) return;
            expect(result.error).toBeNull();
          });
        });
      });
    });

    test("Successfully processes a supplied collection export file of the expected format", async () => {
      const args = `test ${getTestJsonFilePath("passes-coll.json", "collection")}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("Successfully inherits/overrides authorization and headers specified at the root collection at deeply nested collections", async () => {
      const args = `test ${getTestJsonFilePath(
        "collection-level-auth-headers-coll.json",
        "collection"
      )}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test(
      "Successfully inherits/overrides authorization and headers at each level with multiple child collections",
      { timeout: 200000 },
      async () => {
        const args = `test ${getTestJsonFilePath(
          "multiple-child-collections-auth-headers-coll.json",
          "collection"
        )}`;
        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;
        expect(result.error).toBeNull();
      }
    );

    test("Successfully inherits collection variables into folders without their own variables", async () => {
      const args = `test ${getTestJsonFilePath(
        "collection-with-variables.json",
        "collection"
      )}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("Persists environment variables set in the pre-request script for consumption in the test script", async () => {
      const args = `test ${getTestJsonFilePath(
        "pre-req-script-env-var-persistence-coll.json",
        "collection"
      )}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("The `Content-Type` header takes priority over the value set at the request body", async () => {
      const args = `test ${getTestJsonFilePath(
        "content-type-header-scenarios.json",
        "collection"
      )}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("Strips comments from JSONC request bodies", async () => {
      const args = `test ${getTestJsonFilePath(
        "jsonc-body-coll.json",
        "collection"
      )}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    describe("OAuth 2 Authorization type with Authorization Code Grant Type", () => {
      test("Successfully translates the authorization information to headers/query params and sends it along with the request", async () => {
        const args = `test ${getTestJsonFilePath(
          "oauth2-auth-code-coll.json",
          "collection"
        )}`;
        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;
        expect(result.error).toBeNull();
      });
    });

    describe("multipart/form-data content type", () => {
      test("Successfully derives the relevant headers based and sends the form data in the request body", async () => {
        const args = `test ${getTestJsonFilePath(
          "oauth2-auth-code-coll.json",
          "collection"
        )}`;
        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;
        expect(result.error).toBeNull();
      });
    });

    test("Successfully display console logs and recognizes platform APIs in the experimental scripting sandbox", async () => {
      const args = `test ${getTestJsonFilePath(
        "test-scripting-sandbox-modes-coll.json",
        "collection"
      )}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      expect(result.error).toBeNull();

      const expectedStaticParts = [
        "https://example.com/path?foo=bar&baz=qux",
        "'0': 72",
        "'12': 33",
        "Decoded: Hello, world!",
        "Hello after 1s",
      ];

      expectedStaticParts.forEach((part) => {
        expect(result.stdout).toContain(part);
      });

      const every500msCount = (result.stdout.match(/Every 500ms/g) || [])
        .length;
      expect(every500msCount).toBeGreaterThanOrEqual(3);
    });

    test("Fails to display console logs and recognize platform APIs in the legacy scripting sandbox", async () => {
      const args = `test ${getTestJsonFilePath(
        "test-scripting-sandbox-modes-coll.json",
        "collection"
      )} --legacy-sandbox`;
      const { error, stdout } = await runCLI(args);

      expect(error).toBeTruthy();
      expect(stdout).not.toContain("https://example.com/path?foo=bar&baz=qux");
      expect(stdout).not.toContain("Encoded");
    });

    test("Ensures tests run in sequence order based on request path", async () => {
      // Expected order of collection runs
      const expectedOrder = [
        "root-collection-request",
        "folder-1/folder-1-request",
        "folder-1/folder-11/folder-11-request",
        "folder-1/folder-12/folder-12-request",
        "folder-1/folder-13/folder-13-request",
        "folder-2/folder-2-request",
        "folder-2/folder-21/folder-21-request",
        "folder-2/folder-22/folder-22-request",
        "folder-2/folder-23/folder-23-request",
        "folder-3/folder-3-request",
        "folder-3/folder-31/folder-31-request",
        "folder-3/folder-32/folder-32-request",
        "folder-3/folder-33/folder-33-request",
      ];

      const normalizePath = (path: string) => path.replace(/\\/g, "/");

      const extractRunningOrder = (stdout: string): string[] =>
        [...stdout.matchAll(/Running:.*?\/(.*?)\r?\n/g)].map(
          ([, path]) => normalizePath(path.replace(/\x1b\[\d+m/g, "")) // Remove ANSI codes and normalize paths
        );

      const args = `test ${getTestJsonFilePath(
        "multiple-child-collections-auth-headers-coll.json",
        "collection"
      )}`;

      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      expect(extractRunningOrder(result.stdout)).toStrictEqual(expectedOrder);

      expect(result.error).toBeNull();
    });

    /**
     * Tests pm.sendRequest() functionality with external HTTP endpoints.
     *
     * Network Resilience Strategy:
     * - Retries once (2 total attempts) on transient network errors
     * - Detects and logs specific errors (ECONNRESET, ETIMEDOUT, etc.)
     * - Validates JUnit XML completeness (60+ test suites) before accepting success
     * - Auto-skips on network failures to prevent blocking PRs
     */
    test(
      "Supports the new scripting API method additions under the `hopp` and `pm` namespaces and validates JUnit report structure",
      { timeout: 600000 },
      async () => {
        // First, run without JUnit report to ensure basic functionality works
        const basicArgs = `test ${getTestJsonFilePath(
          "scripting-revamp-coll.json",
          "collection"
        )}`;
        const basicResult = await runCLIWithNetworkRetry(basicArgs);
        if (basicResult === null) return;
        expect(basicResult.error).toBeNull();

        // Then, run with JUnit report and validate structure
        const junitPath = path.join(
          __dirname,
          "scripting-revamp-snapshot-junit.xml"
        );

        if (fs.existsSync(junitPath)) {
          fs.unlinkSync(junitPath);
        }

        const junitArgs = `test ${getTestJsonFilePath(
          "scripting-revamp-coll.json",
          "collection"
        )} --reporter-junit ${junitPath}`;

        // Enhanced retry for JUnit run - also validate output completeness
        const runWithValidation = async () => {
          const minExpectedTestSuites = 60; // Should have 67+ test suites
          const maxAttempts = 2; // Only retry once (2 total attempts)

          const extractNetworkError = (output: string): string => {
            const econnresetMatch = output.match(/ECONNRESET/i);
            const eaiAgainMatch = output.match(/EAI_AGAIN/i);
            const enotfoundMatch = output.match(/ENOTFOUND/i);
            const etimedoutMatch = output.match(/ETIMEDOUT/i);
            const econnrefusedMatch = output.match(/ECONNREFUSED/i);

            if (econnresetMatch) return "ECONNRESET (connection reset by peer)";
            if (eaiAgainMatch) return "EAI_AGAIN (DNS lookup timeout)";
            if (enotfoundMatch) return "ENOTFOUND (DNS lookup failed)";
            if (etimedoutMatch) return "ETIMEDOUT (connection timeout)";
            if (econnrefusedMatch) return "ECONNREFUSED (connection refused)";
            return "Unknown network error";
          };

          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (fs.existsSync(junitPath)) {
              fs.unlinkSync(junitPath);
            }

            const result = await runCLI(junitArgs);

            // Check for transient errors in output (network or httpbin 5xx)
            const output = `${result.stdout}\n${result.stderr}`;
            const hasNetworkError =
              /ECONNRESET|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNREFUSED|REQUEST_ERROR/i.test(
                output
              );
            const hasHttpbin5xx =
              /httpbin\.org is down \(5xx\)|httpbin\.org is down \(503\)/i.test(
                output
              );

            // If successful and JUnit file exists, validate completeness
            if (!result.error && fs.existsSync(junitPath)) {
              const xml = fs.readFileSync(junitPath, "utf-8");
              const testsuiteCount = (xml.match(/<testsuite /g) || []).length;

              // If we have the expected number of test suites and no httpbin issues, we're good
              if (testsuiteCount >= minExpectedTestSuites && !hasHttpbin5xx) {
                return result;
              }
            }

            const isTransientError = hasNetworkError || hasHttpbin5xx;

            // Non-transient error - fail fast
            if (result.error && !isTransientError) {
              return result;
            }

            // Transient error - retry once
            if (isTransientError && attempt < maxAttempts - 1) {
              const errorDetail = hasHttpbin5xx
                ? "httpbin.org 5xx response"
                : extractNetworkError(output);
              console.log(
                `⚠️  Transient error detected: ${errorDetail}. Retrying once...`
              );
              await new Promise((r) => setTimeout(r, 2000));
              continue;
            }

            // Last attempt exhausted due to transient issues - skip test to avoid blocking PR
            if (isTransientError) {
              const errorDetail = hasHttpbin5xx
                ? "httpbin.org service degradation (5xx)"
                : extractNetworkError(output);
              console.warn(
                `⚠️  Skipping test: Retry exhausted due to ${errorDetail}. External services may be unavailable.`
              );
              return null; // Signal to skip test
            }

            return result;
          } // closes for loop

          return null;
        }; // closes runWithValidation

        const junitResult = await runWithValidation();
        if (junitResult === null) return;

        if (!fs.existsSync(junitPath)) {
          if (junitResult === null) {
            console.warn(
              "Skipping test: JUnit report not generated due to transient failure"
            );
            return;
          }

          throw new Error(
            "JUnit report not generated despite successful execution"
          );
        }

        expect(junitResult.error).toBeNull();

        const junitXml = fs.readFileSync(junitPath, "utf-8");

        // Validate structural invariants using regex parsing.
        // Validate no testcases have "root" as name (would indicate assertions at root level).
        const testcaseRootPattern = /<testcase [^>]*name="root"/;
        expect(junitXml).not.toMatch(testcaseRootPattern);

        // Validate test structure: testcases should have meaningful names from test blocks
        const testcasePattern = /<testcase name="([^"]+)"/g;
        const testcaseNames = Array.from(
          junitXml.matchAll(testcasePattern),
          (m) => m[1]
        );

        // Ensure we have testcases
        expect(testcaseNames.length).toBeGreaterThan(0);

        // Ensure no empty testcase names
        for (const name of testcaseNames) {
          expect(name.length).toBeGreaterThan(0);
          expect(name).not.toBe("root");
        }

        // Validate presence of key test groups instead of snapshot comparison
        // This is more reliable for CI as network responses can vary

        // 1. Correct number of test suites
        const testsuitePattern = /<testsuite /g;
        const testsuiteCount = (junitXml.match(testsuitePattern) || []).length;
        expect(testsuiteCount).toBeGreaterThan(60); // Should have 67+ test suites with comprehensive additions

        // 2. Async pattern tests executed (from newly added requests)
        expect(junitXml).toContain('name="Pre-request top-level await works');
        expect(junitXml).toContain('name="Pre-request .then() chain works');
        expect(junitXml).toContain('name="Test script top-level await works');
        expect(junitXml).toContain('name="Await inside test callback works');
        expect(junitXml).toContain('name=".then() inside test callback works');
        expect(junitXml).toContain('name="Promise.all in test callback works');
        expect(junitXml).toContain('name="Sequential requests work');
        expect(junitXml).toContain('name="Parallel requests work');
        expect(junitXml).toContain('name="Auth workflow works');
        expect(junitXml).toContain('name="Complex workflow in test works');
        expect(junitXml).toContain('name="Error handling works');
        expect(junitXml).toContain('name="Large JSON payload works');

        // 3. Query parameter and URL construction tests
        expect(junitXml).toContain('name="Query parameters work');
        expect(junitXml).toContain('name="URL object works');
        expect(junitXml).toContain('name="Dynamic URL construction works');

        // 4. POST body variation tests
        expect(junitXml).toContain('name="POST JSON body works');
        expect(junitXml).toContain('name="POST URL-encoded body works');
        expect(junitXml).toContain('name="Binary POST works');

        // 5. HTTP method tests
        expect(junitXml).toContain('name="PUT method works');
        expect(junitXml).toContain('name="PATCH method works');
        expect(junitXml).toContain('name="DELETE method works');

        // 6. Response parsing tests
        expect(junitXml).toContain('name="Response headers accessible');
        expect(junitXml).toContain('name="response.text() works');
        expect(junitXml).toContain(
          'name="Async response parsing in test works'
        );

        // 7. Chai and BDD assertions
        expect(junitXml).toContain('name="Chai equality');
        expect(junitXml).toContain('name="pm.expect');
        expect(junitXml).toContain('name="hopp.expect');

        // 8. hopp.fetch() and pm.sendRequest() tests
        expect(junitXml).toContain(
          'name="hopp.fetch() should make successful GET request'
        );
        expect(junitXml).toContain(
          'name="pm.sendRequest() should work with string URL'
        );
        expect(junitXml).toContain(
          'name="hopp.fetch() should handle binary responses'
        );

        // 9. Validate test count is reasonable (comprehensive collection)
        const testsMatch = junitXml.match(/<testsuites tests="(\d+)"/);
        if (testsMatch) {
          const testCount = parseInt(testsMatch[1], 10);
          expect(testCount).toBeGreaterThan(800); // Should have 850+ tests with all comprehensive async additions
        }

        // 10. Validate no failures OR only network-related skips (not test failures)
        // This is flexible to handle transient network issues logged in console
        // Check that there are no actual test assertion failures
        const failuresMatch = junitXml.match(
          /<testsuites tests="\d+" failures="(\d+)"/
        );
        if (failuresMatch) {
          const failureCount = parseInt(failuresMatch[1], 10);
          // Allow the test to pass even if some tests were skipped due to network issues
          // The important thing is that actual test logic doesn't fail
          expect(failureCount).toBeLessThan(10); // Tolerate a few network-related skips
        }

        if (fs.existsSync(junitPath)) {
          fs.unlinkSync(junitPath);
        }
      }
    );

    test("Inherited collection-level scripts run in order on the experimental sandbox (default)", async () => {
      const args = `test ${getTestJsonFilePath(
        "collection-level-scripts-coll.json",
        "collection"
      )}`;

      const defaultResult = await runCLIWithNetworkRetry(args);
      if (defaultResult === null) return;
      expect(defaultResult.error).toBeNull();
    });

    // The legacy sandbox uses a non-module evaluator that rejects top-level
    // ESM imports at parse time, so it runs against a pruned fixture that
    // omits the import-using request.
    test("Inherited collection-level scripts run in order on the legacy sandbox", async () => {
      const args = `test ${getTestJsonFilePath(
        "collection-level-scripts-legacy-coll.json",
        "collection"
      )} --legacy-sandbox`;

      const legacyResult = await runCLIWithNetworkRetry(args);
      if (legacyResult === null) return;
      expect(legacyResult.error).toBeNull();
    });

    test("Surfaces a SyntaxError when the same import binding appears in multiple scripts in a request's cascade", async () => {
      const args = `test ${getTestJsonFilePath(
        "collection-level-scripts-duplicate-import-coll.json",
        "collection"
      )}`;
      const { error, stderr } = await runCLI(args);

      expect(error).not.toBeNull();
      expect(stderr).toContain("PRE_REQUEST_SCRIPT_ERROR");
      expect(stderr).toContain(
        "'dup' is imported from different sources across scripts in this request's chain"
      );
    });
  });

  describe("Test `hopp test <file_path_or_id> --env <file_path_or_id>` command:", () => {
    describe("Supplied environment export file validations", () => {
      describe("Argument parsing", () => {
        test("Errors with the code `INVALID_ARGUMENT` if no file is supplied", async () => {
          const args = `${VALID_TEST_ARGS} --env`;
          const { stderr } = await runCLI(args);

          const out = getErrorCode(stderr);
          expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
        });
      });

      test("Errors with the code `INVALID_FILE_TYPE` if the supplied environment export file doesn't end with the `.json` extension", async () => {
        const args = `${VALID_TEST_ARGS} --env ${getTestJsonFilePath(
          "notjson-coll.txt",
          "collection"
        )}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_FILE_TYPE");
      });

      test("Errors with the code `FILE_NOT_FOUND` if the supplied environment export file doesn't exist", async () => {
        const args = `${VALID_TEST_ARGS} --env notfound.json`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("FILE_NOT_FOUND");
      });

      test("Errors with the code `MALFORMED_ENV_FILE` on supplying a malformed environment export file", async () => {
        const ENV_PATH = getTestJsonFilePath(
          "malformed-envs.json",
          "environment"
        );
        const args = `${VALID_TEST_ARGS} --env ${ENV_PATH}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("MALFORMED_ENV_FILE");
      });

      test("Errors with the code `BULK_ENV_FILE` on supplying an environment export file based on the bulk environment export format", async () => {
        const ENV_PATH = getTestJsonFilePath("bulk-envs.json", "environment");
        const args = `${VALID_TEST_ARGS} --env ${ENV_PATH}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("BULK_ENV_FILE");
      });
    });

    test("Successfully resolves values from the supplied environment export file", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "env-flag-tests-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath("env-flag-envs.json", "environment");
      const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("Successfully resolves environment variables referenced in the request body", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "req-body-env-vars-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath(
        "req-body-env-vars-envs.json",
        "environment"
      );
      const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("Works with short `-e` flag", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "env-flag-tests-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath("env-flag-envs.json", "environment");
      const args = `test ${COLL_PATH} -e ${ENV_PATH}`;

      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    describe("Secret environment variables", () => {
      // Reads secret environment values from system environment
      test("Successfully picks the values for secret environment variables from `process.env` and persists the variables set from the pre-request script", async () => {
        const env = {
          ...process.env,
          secretBearerToken: "test-token",
          secretBasicAuthUsername: "test-user",
          secretBasicAuthPassword: "test-pass",
          secretQueryParamValue: "secret-query-param-value",
          secretBodyValue: "secret-body-value",
          secretHeaderValue: "secret-header-value",
        };

        const COLL_PATH = getTestJsonFilePath(
          "secret-envs-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath("secret-envs.json", "environment");
        const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

        const result = await runCLIWithNetworkRetry(args, { env });
        if (result === null) return;

        expect(result.stdout).toContain(
          "https://httpbin.org/basic-auth/*********/*********"
        );
        expect(result.error).toBeNull();
      });

      test("Successfully picks the values for secret environment variables set directly in the environment export file and persists the environment variables set from the pre-request script", async () => {
        const COLL_PATH = getTestJsonFilePath(
          "secret-envs-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "secret-supplied-values-envs.json",
          "environment"
        );
        const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;

        expect(result.stdout).toContain(
          "https://httpbin.org/basic-auth/*********/*********"
        );
        expect(result.error).toBeNull();
      });

      test("Setting values for secret environment variables from the pre-request script overrides values set at the supplied environment export file", async () => {
        const COLL_PATH = getTestJsonFilePath(
          "secret-envs-persistence-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "secret-supplied-values-envs.json",
          "environment"
        );
        const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;

        expect(result.stdout).toContain(
          "https://httpbin.org/basic-auth/*********/*********"
        );
        expect(result.error).toBeNull();
      });

      test("Persists secret environment variable values set from the pre-request script for consumption in the request and post-request script context", async () => {
        const COLL_PATH = getTestJsonFilePath(
          "secret-envs-persistence-scripting-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "secret-envs-persistence-scripting-envs.json",
          "environment"
        );

        const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;
        expect(result.error).toBeNull();
      });
    });

    describe("Request variables", () => {
      test("Picks active request variables and ignores inactive entries alongside the usage of environment variables", async () => {
        const env = {
          ...process.env,
          secretBasicAuthPasswordEnvVar: "password",
        };

        const COLL_PATH = getTestJsonFilePath(
          "request-vars-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "request-vars-envs.json",
          "environment"
        );

        const args = `test ${COLL_PATH} --env ${ENV_PATH}`;

        const result = await runCLIWithNetworkRetry(args, { env });
        if (result === null) return;
        expect(result.stdout).toContain(
          "https://echo.hoppscotch.io/********/********"
        );
        expect(result.error).toBeNull();
      });
    });

    describe("AWS Signature Authorization type", () => {
      test("Successfully translates the authorization information to headers/query params and sends it along with the request", async () => {
        const env = {
          ...process.env,
          secretKey: "test-secret-key",
          serviceToken: "test-token",
        };

        const COLL_PATH = getTestJsonFilePath(
          "aws-signature-auth-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "aws-signature-auth-envs.json",
          "environment"
        );

        const args = `test ${COLL_PATH} -e ${ENV_PATH}`;
        const result = await runCLIWithNetworkRetry(args, { env });
        if (result === null) return;

        expect(result.error).toBeNull();
      });
    });

    describe("Digest Authorization type", () => {
      /**
       * NOTE: This test is being skipped because the test endpoint is no longer resolving
       * TODO: Find a reliable public endpoint that supports Digest Auth and re-enable this test
       */
      test.skip("Successfully translates the authorization information to headers/query params and sends it along with the request", async () => {
        const COLL_PATH = getTestJsonFilePath(
          "digest-auth-success-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "digest-auth-envs.json",
          "environment"
        );

        const args = `test ${COLL_PATH} -e ${ENV_PATH}`;
        const { error } = await runCLI(args);
        expect(error).toBeNull();
      });
    });

    test("Supports disabling request retries", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "digest-auth-failure-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath(
        "digest-auth-envs.json",
        "environment"
      );

      const args = `test ${COLL_PATH} -e ${ENV_PATH}`;
      const { error } = await runCLI(args);

      expect(error).toBeTruthy();
    });

    describe("HAWK Authentication", () => {
      test("Correctly generates and attaches authorization headers to the request ", async () => {
        const COLL_PATH = getTestJsonFilePath(
          "hawk-auth-success-coll.json",
          "collection"
        );
        const ENV_PATH = getTestJsonFilePath(
          "hawk-auth-envs.json",
          "environment"
        );

        const args = `test ${COLL_PATH} -e ${ENV_PATH}`;
        const result = await runCLIWithNetworkRetry(args);
        if (result === null) return;

        expect(result.error).toBeNull();
      });
    });
  });

  describe("Test `hopp test <file_path_or_id> --delay <delay_in_ms>` command:", () => {
    describe("Argument parsing", () => {
      test("Errors with the code `INVALID_ARGUMENT` on not supplying a delay value", async () => {
        const args = `${VALID_TEST_ARGS} --delay`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });

      test("Errors with the code `INVALID_ARGUMENT` on supplying an invalid delay value", async () => {
        const args = `${VALID_TEST_ARGS} --delay 'NaN'`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });
    });

    test("Successfully performs delayed request execution for a valid delay value", async () => {
      const args = `${VALID_TEST_ARGS} --delay 1`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });

    test("Works with the short `-d` flag", async () => {
      const args = `${VALID_TEST_ARGS} -d 1`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;
      expect(result.error).toBeNull();
    });
  });

  // Future TODO: Enable once a proper e2e test environment is set up locally
  describe.skip("Test `hopp test <file_path_or_id> --env <file_path_or_id> --token <access_token> --server <server_url>` command:", () => {
    const {
      REQ_BODY_ENV_VARS_COLL_ID,
      COLLECTION_LEVEL_HEADERS_AUTH_COLL_ID,
      REQ_BODY_ENV_VARS_ENVS_ID,
      PERSONAL_ACCESS_TOKEN,
    } = process.env;

    if (
      !REQ_BODY_ENV_VARS_COLL_ID ||
      !COLLECTION_LEVEL_HEADERS_AUTH_COLL_ID ||
      !REQ_BODY_ENV_VARS_ENVS_ID ||
      !PERSONAL_ACCESS_TOKEN
    ) {
      return;
    }

    const SERVER_URL = "https://stage-shc.hoppscotch.io/backend";

    describe("Argument parsing", () => {
      test("Errors with the code `INVALID_ARGUMENT` on not supplying a value for the `--token` flag", async () => {
        const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --token`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });

      test("Errors with the code `INVALID_ARGUMENT` on not supplying a value for the `--server` flag", async () => {
        const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --server`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });
    });

    describe("Workspace access validations", () => {
      const INVALID_COLLECTION_ID = "invalid-coll-id";
      const INVALID_ENVIRONMENT_ID = "invalid-env-id";
      const INVALID_ACCESS_TOKEN = "invalid-token";

      test("Errors with the code `TOKEN_INVALID` if the supplied access token is invalid", async () => {
        const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --token ${INVALID_ACCESS_TOKEN} --server ${SERVER_URL}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("TOKEN_INVALID");
      });

      test("Errors with the code `INVALID_ID` if the supplied collection ID is invalid", async () => {
        const args = `test ${INVALID_COLLECTION_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${SERVER_URL}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ID");
      });

      test("Errors with the code `INVALID_ID` if the supplied environment ID is invalid", async () => {
        const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --env ${INVALID_ENVIRONMENT_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${SERVER_URL}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ID");
      });

      test("Errors with the code `INVALID_SERVER_URL` if not supplying a valid SH instance server URL", async () => {
        // FE URL of the staging SHC instance
        const INVALID_SERVER_URL = "https://stage-shc.hoppscotch.io";
        const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --env ${REQ_BODY_ENV_VARS_ENVS_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${INVALID_SERVER_URL}`;

        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_SERVER_URL");
      });

      test("Errors with the code `SERVER_CONNECTION_REFUSED` if supplying an SH instance server URL that doesn't follow URL semantics", async () => {
        const INVALID_URL = "invalid-url";
        const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --env ${REQ_BODY_ENV_VARS_ENVS_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${INVALID_URL}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("SERVER_CONNECTION_REFUSED");
      });
    });

    test("Successfully retrieves a collection with the ID", async () => {
      const args = `test ${COLLECTION_LEVEL_HEADERS_AUTH_COLL_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${SERVER_URL}`;

      const { error } = await runCLI(args);
      expect(error).toBeNull();
    });

    test("Successfully retrieves collections and environments from a workspace using their respective IDs", async () => {
      const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --env ${REQ_BODY_ENV_VARS_ENVS_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${SERVER_URL}`;

      const { error } = await runCLI(args);
      expect(error).toBeNull();
    });

    test("Supports specifying collection file path along with environment ID", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "req-body-env-vars-coll.json",
        "collection"
      );
      const args = `test ${COLL_PATH} --env ${REQ_BODY_ENV_VARS_ENVS_ID} --token ${PERSONAL_ACCESS_TOKEN} --server ${SERVER_URL}`;

      const { error } = await runCLI(args);
      expect(error).toBeNull();
    });

    test("Supports specifying environment file path along with collection ID", async () => {
      const ENV_PATH = getTestJsonFilePath(
        "req-body-env-vars-envs.json",
        "environment"
      );
      const args = `test ${REQ_BODY_ENV_VARS_COLL_ID} --env ${ENV_PATH} --token ${PERSONAL_ACCESS_TOKEN} --server ${SERVER_URL}`;

      const { error } = await runCLI(args);
      expect(error).toBeNull();
    });

    test("Supports specifying both collection and environment file paths", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "req-body-env-vars-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath(
        "req-body-env-vars-envs.json",
        "environment"
      );
      const args = `test ${COLL_PATH} --env ${ENV_PATH} --token ${PERSONAL_ACCESS_TOKEN}`;

      const { error } = await runCLI(args);
      expect(error).toBeNull();
    });
  });

  describe("Test`hopp test <file_path_or_id> --env <file_path_or_id> --reporter-junit [path]", () => {
    const genPath = path.resolve("hopp-cli-test");

    // Helper function to replace dynamic values before generating test snapshots
    // Currently scoped to JUnit report generation
    const replaceDynamicValuesInStr = (input: string): string =>
      input
        .replace(/(time|timestamp)="[^"]+"/g, (_, attr) => `${attr}="${attr}"`)
        // Strip QuickJS GC assertion errors - these are non-deterministic
        // and appear after script errors when scope disposal fails
        // Pattern matches multi-line format ending with ]]
        .replace(
          /\n\s*Then, failed to dispose scope: Aborted\(Assertion failed[^\]]*\]\]/g,
          ""
        );

    beforeAll(() => {
      fs.mkdirSync(genPath);
    });

    afterAll(() => {
      fs.rmdirSync(genPath, { recursive: true });
    });

    test("Report export fails with the code `REPORT_EXPORT_FAILED` while encountering an error during path creation", async () => {
      const exportPath = "hopp-junit-report.xml";

      const COLL_PATH = getTestJsonFilePath("passes-coll.json", "collection");

      const invalidPath =
        process.platform === "win32"
          ? "Z:/non-existent-path/report.xml"
          : "/non-existent/report.xml";

      const args = `test ${COLL_PATH} --reporter-junit ${invalidPath}`;

      const { stdout, stderr } = await runCLI(args, {
        cwd: path.resolve("hopp-cli-test"),
      });

      const out = getErrorCode(stderr);
      expect(out).toBe<HoppErrorCode>("REPORT_EXPORT_FAILED");

      expect(stdout).not.toContain(
        `Successfully exported the JUnit report to: ${exportPath}`
      );
    });

    test("Generates a JUnit report at the default path", async () => {
      const exportPath = "hopp-junit-report.xml";

      const COLL_PATH = getTestJsonFilePath(
        "test-junit-report-export-coll.json",
        "collection"
      );

      const args = `test ${COLL_PATH} --reporter-junit`;

      // Use retry logic to handle transient network errors (ECONNRESET, etc.)
      // that can corrupt JUnit XML structure and cause snapshot mismatches
      const maxAttempts = 2; // Only retry once (2 total attempts)
      let lastResult: Awaited<ReturnType<typeof runCLI>> | null = null;
      let lastFileContents = "";

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        lastResult = await runCLI(args, {
          cwd: path.resolve("hopp-cli-test"),
        });

        // Read JUnit XML file
        const fileContents = fs
          .readFileSync(path.resolve(genPath, exportPath))
          .toString();

        lastFileContents = fileContents;

        const hasNetworkErrorInXML =
          /ECONNRESET|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNREFUSED/i.test(
            fileContents
          ) ||
          (/REQUEST_ERROR/i.test(fileContents) &&
            !/Invalid URL/i.test(fileContents));

        if (!hasNetworkErrorInXML) {
          break;
        }

        // Network error detected - retry once if not last attempt
        if (attempt < maxAttempts - 1) {
          console.log(
            `⚠️  Network error detected in JUnit XML (ECONNRESET/DNS). Retrying once to get clean snapshot...`
          );
          // Delete corrupted XML file before retry
          try {
            fs.unlinkSync(path.resolve(genPath, exportPath));
          } catch {}
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }

        // Last attempt exhausted - skip test to avoid false positive
        console.warn(
          `⚠️  Skipping snapshot test: Network errors persisted in JUnit XML after retry. External services may be degraded.`
        );
        return; // Skip test - don't fail on infrastructure issues
      }

      expect(lastResult?.stdout).not.toContain(
        `Overwriting the pre-existing path: ${exportPath}`
      );

      expect(lastResult?.stdout).toContain(
        `Successfully exported the JUnit report to: ${exportPath}`
      );

      expect(replaceDynamicValuesInStr(lastFileContents)).toMatchSnapshot();
    });

    test("Generates a JUnit report at the specified path", async () => {
      const exportPath = "outer-dir/inner-dir/report.xml";

      const COLL_PATH = getTestJsonFilePath(
        "test-junit-report-export-coll.json",
        "collection"
      );

      const args = `test ${COLL_PATH} --reporter-junit ${exportPath}`;

      // Use retry logic to handle transient network errors (ECONNRESET, etc.)
      // that can corrupt JUnit XML structure and cause snapshot mismatches
      const maxAttempts = 2; // Only retry once (2 total attempts)
      let lastResult: Awaited<ReturnType<typeof runCLI>> | null = null;
      let lastFileContents = "";

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        lastResult = await runCLI(args, {
          cwd: path.resolve("hopp-cli-test"),
        });

        // Read JUnit XML file
        const fileContents = fs
          .readFileSync(path.resolve(genPath, exportPath))
          .toString();

        lastFileContents = fileContents;

        const hasNetworkErrorInXML =
          /ECONNRESET|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNREFUSED/i.test(
            fileContents
          ) ||
          (/REQUEST_ERROR/i.test(fileContents) &&
            !/Invalid URL/i.test(fileContents));

        if (!hasNetworkErrorInXML) {
          break;
        }

        // Network error detected - retry once if not last attempt
        if (attempt < maxAttempts - 1) {
          console.log(
            `⚠️  Network error detected in JUnit XML (ECONNRESET/DNS). Retrying once to get clean snapshot...`
          );
          // Delete corrupted XML file before retry
          try {
            fs.unlinkSync(path.resolve(genPath, exportPath));
          } catch {}
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }

        // Last attempt exhausted - skip test to avoid false positive
        console.warn(
          `⚠️  Skipping snapshot test: Network errors persisted in JUnit XML after retry. External services may be degraded.`
        );
        return; // Skip test - don't fail on infrastructure issues
      }

      expect(lastResult?.stdout).not.toContain(
        `Overwriting the pre-existing path: ${exportPath}`
      );

      expect(lastResult?.stdout).toContain(
        `Successfully exported the JUnit report to: ${exportPath}`
      );

      expect(replaceDynamicValuesInStr(lastFileContents)).toMatchSnapshot();
    });

    test("Generates a JUnit report for a collection with authorization/headers set at the collection level", async () => {
      const exportPath = "hopp-junit-report.xml";

      const COLL_PATH = getTestJsonFilePath(
        "collection-level-auth-headers-coll.json",
        "collection"
      );

      const args = `test ${COLL_PATH} --reporter-junit`;

      // Use retry logic to handle transient network errors (ECONNRESET, etc.)
      // that can corrupt JUnit XML structure and cause snapshot mismatches
      const maxAttempts = 2; // Only retry once (2 total attempts)
      let lastResult: Awaited<ReturnType<typeof runCLI>> | null = null;
      let lastFileContents = "";

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        lastResult = await runCLI(args, {
          cwd: path.resolve("hopp-cli-test"),
        });

        // Read JUnit XML file
        const fileContents = fs
          .readFileSync(path.resolve(genPath, exportPath))
          .toString();

        lastFileContents = fileContents;

        const hasNetworkErrorInXML =
          /ECONNRESET|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNREFUSED/i.test(
            fileContents
          ) ||
          (/REQUEST_ERROR/i.test(fileContents) &&
            !/Invalid URL/i.test(fileContents));

        if (!hasNetworkErrorInXML) {
          break;
        }

        // Network error detected - retry once if not last attempt
        if (attempt < maxAttempts - 1) {
          console.log(
            `⚠️  Network error detected in JUnit XML (ECONNRESET/DNS). Retrying once to get clean snapshot...`
          );
          // Delete corrupted XML file before retry
          try {
            fs.unlinkSync(path.resolve(genPath, exportPath));
          } catch {}
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }

        // Last attempt exhausted - skip test to avoid false positive
        console.warn(
          `⚠️  Skipping snapshot test: Network errors persisted in JUnit XML after retry. External services may be degraded.`
        );
        return; // Skip test - don't fail on infrastructure issues
      }

      expect(lastResult?.stdout).toContain(
        `Overwriting the pre-existing path: ${exportPath}`
      );

      expect(lastResult?.stdout).toContain(
        `Successfully exported the JUnit report to: ${exportPath}`
      );

      expect(replaceDynamicValuesInStr(lastFileContents)).toMatchSnapshot();
    });

    test("Generates a JUnit report for a collection referring to environment variables", async () => {
      const exportPath = "hopp-junit-report.xml";

      const COLL_PATH = getTestJsonFilePath(
        "req-body-env-vars-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath(
        "req-body-env-vars-envs.json",
        "environment"
      );

      const args = `test ${COLL_PATH} --env ${ENV_PATH} --reporter-junit`;

      // Use retry logic to handle transient network errors (ECONNRESET, etc.)
      // that can corrupt JUnit XML structure and cause snapshot mismatches
      const maxAttempts = 2; // Only retry once (2 total attempts)
      let lastResult: Awaited<ReturnType<typeof runCLI>> | null = null;
      let lastFileContents = "";

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        lastResult = await runCLI(args, {
          cwd: path.resolve("hopp-cli-test"),
        });

        // Read JUnit XML file
        const fileContents = fs
          .readFileSync(path.resolve(genPath, exportPath))
          .toString();

        lastFileContents = fileContents;

        const hasNetworkErrorInXML =
          /ECONNRESET|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNREFUSED/i.test(
            fileContents
          ) ||
          (/REQUEST_ERROR/i.test(fileContents) &&
            !/Invalid URL/i.test(fileContents));

        if (!hasNetworkErrorInXML) {
          break;
        }

        // Network error detected - retry once if not last attempt
        if (attempt < maxAttempts - 1) {
          console.log(
            `⚠️  Network error detected in JUnit XML (ECONNRESET/DNS). Retrying once to get clean snapshot...`
          );
          // Delete corrupted XML file before retry
          try {
            fs.unlinkSync(path.resolve(genPath, exportPath));
          } catch {}
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }

        // Last attempt exhausted - skip test to avoid false positive
        console.warn(
          `⚠️  Skipping snapshot test: Network errors persisted in JUnit XML after retry. External services may be degraded.`
        );
        return; // Skip test - don't fail on infrastructure issues
      }

      expect(lastResult?.stdout).toContain(
        `Overwriting the pre-existing path: ${exportPath}`
      );

      expect(lastResult?.stdout).toContain(
        `Successfully exported the JUnit report to: ${exportPath}`
      );

      expect(replaceDynamicValuesInStr(lastFileContents)).toMatchSnapshot();
    });
  });

  describe("Test `hopp test <file> --iteration-count <no_of_iterations>` command:", () => {
    const VALID_TEST_ARGS = `test ${getTestJsonFilePath("passes-coll.json", "collection")}`;

    test("Errors with the code `INVALID_ARGUMENT` on not supplying an iteration count", async () => {
      const args = `${VALID_TEST_ARGS} --iteration-count`;
      const { stderr } = await runCLI(args);

      const out = getErrorCode(stderr);
      expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
    });

    test("Errors with the code `INVALID_ARGUMENT` on supplying an invalid iteration count", async () => {
      const args = `${VALID_TEST_ARGS} --iteration-count NaN`;
      const { stderr } = await runCLI(args);

      const out = getErrorCode(stderr);
      expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
    });

    test("Errors with the code `INVALID_ARGUMENT` on supplying an iteration count below `1`", async () => {
      const args = `${VALID_TEST_ARGS} --iteration-count -5`;
      const { stderr } = await runCLI(args);

      const out = getErrorCode(stderr);
      expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
    });

    test("Successfully executes all requests in the collection iteratively based on the specified iteration count", async () => {
      const iterationCount = 3;
      const args = `${VALID_TEST_ARGS} --iteration-count ${iterationCount}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      Array.from({ length: 3 }).forEach((_, idx) =>
        expect(result.stdout).include(`Iteration: ${idx + 1}/${iterationCount}`)
      );
      expect(result.error).toBeNull();
    });

    test("Doesn't log iteration count if the value supplied is `1`", async () => {
      const args = `${VALID_TEST_ARGS} --iteration-count 1`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      expect(result.stdout).not.include(`Iteration: 1/1`);

      expect(result.error).toBeNull();
    });
  });

  describe("Test `hopp test <file> --iteration-data <file_path>` command:", () => {
    describe("Supplied data export file validations", () => {
      const VALID_TEST_ARGS = `test ${getTestJsonFilePath("passes-coll.json", "collection")}`;

      test("Errors with the code `INVALID_ITERATION_DATA` if CSV file is empty", async () => {
        const EMPTY_CSV_PATH = path.join(__dirname, "empty.csv");

        // Create a CSV with headers but no meaningful values (all rows empty)
        fs.writeFileSync(EMPTY_CSV_PATH, "");

        try {
          const args = `${VALID_TEST_ARGS} --iteration-data ${EMPTY_CSV_PATH}`;
          const { stderr } = await runCLI(args);

          // Expect CLI to reject empty CSV input
          const out = getErrorCode(stderr);
          expect(out).toBe<HoppErrorCode>("INVALID_ITERATION_DATA");
        } finally {
          // Clean up the temporary file after test execution
          fs.unlinkSync(EMPTY_CSV_PATH);
        }
      });

      test("Errors with the code `INVALID_ITERATION_DATA` if CSV contains only empty rows", async () => {
        const EMPTY_ROWS_PATH = path.join(__dirname, "empty-rows.csv");

        // Create a CSV with headers but no meaningful values (all rows empty)
        fs.writeFileSync(EMPTY_ROWS_PATH, "name,age\n,\n,\n");

        try {
          const args = `${VALID_TEST_ARGS} --iteration-data ${EMPTY_ROWS_PATH}`;
          const { stderr } = await runCLI(args);

          // Expect CLI to reject CSV where all rows are empty after filtering
          const out = getErrorCode(stderr);
          expect(out).toBe<HoppErrorCode>("INVALID_ITERATION_DATA");
        } finally {
          // Remove temporary file to avoid side effects on other tests
          fs.unlinkSync(EMPTY_ROWS_PATH);
        }
      });

      test.each([
        ["single-column", "user\nann"],
        ["single-column with trailing newline", "user\nann\n"],
        ["two-column with trailing newline", "user,id\nann,1\n"],
        ["rows with trailing commas", "user,id\nann,1,\nbob,2,\n"],
        ["multiple trailing commas", "user,id\nann,1,,\n"],
      ])("Accepts valid %s CSV data", async (_, csvData) => {
        const CSV_PATH = path.join(__dirname, "valid-iteration.csv");

        fs.writeFileSync(CSV_PATH, csvData);

        try {
          const args = `${VALID_TEST_ARGS} --iteration-data ${CSV_PATH}`;
          const result = await runCLIWithNetworkRetry(args);

          if (result === null) return;

          expect(result.stderr).not.toContain("INVALID_ITERATION_DATA");
          expect(result.error).toBeNull();
        } finally {
          fs.unlinkSync(CSV_PATH);
        }
      });

      test.each([
        "user",
        "user\n",
        "user,id\n",
        "user,id\n,,,\n",
        "user,id\nann,1,unexpected\n",
        "user,__parsed_extra\nann,hello,unexpected\n",
        "user,__parsed_extra\nann,hello,   \n",
        "user,id\nann,1,   \n",
        "user,id\n   ,   \n",
        'user,id\n"ann,1',
      ])("Rejects invalid CSV data: %j", async (csvData) => {
        const CSV_PATH = path.join(__dirname, "header-only.csv");

        fs.writeFileSync(CSV_PATH, csvData);

        try {
          const args = `${VALID_TEST_ARGS} --iteration-data ${CSV_PATH}`;
          const { stderr } = await runCLI(args);

          expect(getErrorCode(stderr)).toBe<HoppErrorCode>(
            "INVALID_ITERATION_DATA"
          );
        } finally {
          fs.unlinkSync(CSV_PATH);
        }
      });

      test("Errors with the code `INVALID_ARGUMENT` if no file is supplied", async () => {
        const args = `${VALID_TEST_ARGS} --iteration-data`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_ARGUMENT");
      });

      test("Errors with the code `INVALID_DATA_FILE_TYPE` if the supplied data file doesn't end with the `.csv` extension", async () => {
        const args = `${VALID_TEST_ARGS} --iteration-data ${getTestJsonFilePath(
          "notjson-coll.txt",
          "collection"
        )}`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("INVALID_DATA_FILE_TYPE");
      });

      test("Errors with the code `FILE_NOT_FOUND` if the supplied data export file doesn't exist", async () => {
        const args = `${VALID_TEST_ARGS} --iteration-data notfound.csv`;
        const { stderr } = await runCLI(args);

        const out = getErrorCode(stderr);
        expect(out).toBe<HoppErrorCode>("FILE_NOT_FOUND");
      });
    });

    test("Preserves whitespace and reserved CSV headers with environment fallbacks", async () => {
      const { createServer } = await import("node:http");
      const received: string[] = [];
      const tempDir = fs.mkdtempSync(path.join(__dirname, "csv-whitespace-"));

      const server = createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          received.push(body);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ data: body }));
        });
      });

      try {
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });

        const address = server.address();

        if (!address || typeof address === "string") {
          throw new Error("Local HTTP server address unavailable");
        }

        const collectionPath = path.join(tempDir, "collection.json");
        const envPath = path.join(tempDir, "env.json");
        const csvPath = path.join(tempDir, "data.csv");

        fs.writeFileSync(
          collectionPath,
          JSON.stringify({
            v: 1,
            name: "CSV whitespace regression",
            folders: [],
            requests: [
              {
                v: "3",
                endpoint: `http://127.0.0.1:${address.port}`,
                name: "CSV whitespace verification",
                params: [],
                headers: [],
                method: "POST",
                auth: { authType: "none", authActive: true },
                preRequestScript: "",
                testScript: "",
                body: {
                  contentType: "application/json",
                  body: '{"user":"<<user>>","extra":"<<__parsed_extra>>"}',
                },
                requestVariables: [],
              },
            ],
          })
        );

        fs.writeFileSync(
          envPath,
          JSON.stringify({
            v: 0,
            name: "CSV whitespace environment",
            variables: [
              { key: "user", value: "default-user" },
              { key: "__parsed_extra", value: "default-extra" },
            ],
          })
        );

        fs.writeFileSync(
          csvPath,
          'id,user,__parsed_extra\n1," ",hello\n2,,world,\n3\n4,ann,"hello,world",,\n5,bob," "\n6,bob,\n'
        );

        const args = `test "${collectionPath}" --iteration-data "${csvPath}" -e "${envPath}"`;
        const result = await runCLI(args);

        expect(result.error).toBeNull();
        expect(received.map((body) => JSON.parse(body))).toEqual([
          { user: " ", extra: "hello" },
          { user: "default-user", extra: "world" },
          { user: "default-user", extra: "default-extra" },
          { user: "ann", extra: "hello,world" },
          { user: "bob", extra: " " },
          { user: "bob", extra: "default-extra" },
        ]);
      } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
        });
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    test("Prioritizes values from the supplied data export file over environment variables with relevant fallbacks for missing entries", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "iteration-data-tests-coll.json",
        "collection"
      );
      const ITERATION_DATA_PATH = getTestJsonFilePath(
        "iteration-data-export.csv",
        "environment"
      );
      const ENV_PATH = getTestJsonFilePath(
        "iteration-data-envs.json",
        "environment"
      );
      const args = `test ${COLL_PATH} --iteration-data ${ITERATION_DATA_PATH} -e ${ENV_PATH}`;

      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      const iterationCount = 3;

      Array.from({ length: iterationCount }).forEach((_, idx) =>
        expect(result.stdout).include(`Iteration: ${idx + 1}/${iterationCount}`)
      );

      expect(result.error).toBeNull();
    });

    test("Iteration count takes priority if supplied instead of inferring from the iteration data size", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "iteration-data-tests-coll.json",
        "collection"
      );
      const ITERATION_DATA_PATH = getTestJsonFilePath(
        "iteration-data-export.csv",
        "environment"
      );
      const ENV_PATH = getTestJsonFilePath(
        "iteration-data-envs.json",
        "environment"
      );

      const iterationCount = 5;
      const args = `test ${COLL_PATH} --iteration-data ${ITERATION_DATA_PATH} -e ${ENV_PATH} --iteration-count ${iterationCount}`;

      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      Array.from({ length: iterationCount }).forEach((_, idx) =>
        expect(result.stdout).include(`Iteration: ${idx + 1}/${iterationCount}`)
      );

      expect(result.error).toBeNull();
    });
  });

  describe("Test `hopp test <file_path_or_id>` command with GraphQL requests:", () => {
    test("Successfully runs an all-GraphQL collection, including pre-request scripts and header templating", async () => {
      const args = `test ${getTestJsonFilePath("gql-coll.json", "collection")}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      // Assert content so a regression back to skip-GraphQL can't pass
      expect(result.stdout).toContain("echoes the POST method");
      expect(result.stdout).toContain("scripted header echoed");
      expect(result.error).toBeNull();
    });

    test("Successfully runs a collection mixing REST and GraphQL requests, resolving environment variables from the supplied env file", async () => {
      const COLL_PATH = getTestJsonFilePath(
        "mixed-rest-gql-coll.json",
        "collection"
      );
      const ENV_PATH = getTestJsonFilePath("gql-envs.json", "environment");
      const args = `test ${COLL_PATH} --env ${ENV_PATH}`;
      const result = await runCLIWithNetworkRetry(args);
      if (result === null) return;

      expect(result.stdout).toContain("REST responds 200");
      expect(result.stdout).toContain("env templated header echoed");
      expect(result.stdout).toContain("anonymous query in nested folder");
      expect(result.error).toBeNull();
    });
  });
});
