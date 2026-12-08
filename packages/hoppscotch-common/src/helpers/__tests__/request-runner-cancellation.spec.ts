import * as E from "fp-ts/Either"
import { Subject } from "rxjs"
import { ref, type Ref } from "vue"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import type { HoppRESTResponse } from "~/helpers/types/HoppRESTResponse"
import type { HoppRequestDocument } from "~/helpers/tab/document"
import type { HoppTab } from "~/services/tab"

// ~/modules/i18n transitively imports persistence -> newstore/history ->
// RequestRunner; stubbing it severs the circular evaluation in Vitest.
vi.mock("~/modules/i18n", () => ({
  getI18n: () => (key: string) => key,
}))

vi.mock("~/composables/settings", () => ({
  useSetting: () => ref(false),
}))

vi.mock("@hoppscotch/js-sandbox/web", () => ({
  runPreRequestScript: vi.fn(),
  runTestScript: vi.fn(),
}))

vi.mock("@hoppscotch/js-sandbox/scripting", () => ({
  combineScriptsWithIIFE: (scripts: string[]) =>
    scripts.filter((s) => s.trim().length > 0).join("\n"),
  hasActualScript: (script: string) => script.trim().length > 0,
}))

vi.mock("~/helpers/network", () => ({
  createRESTNetworkRequestStream: vi.fn(),
}))

vi.mock("~/helpers/hopp-fetch", () => ({
  createHoppFetchHook: vi.fn(() => vi.fn()),
}))

vi.mock("~/helpers/backend/mutations/TeamEnvironment", () => ({
  updateTeamEnvironment: vi.fn(() => () => Promise.resolve()),
}))

vi.mock("~/platform", () => ({
  platform: {
    platformFeatureFlags: { cookiesEnabled: false },
  },
}))

const envMocks = vi.hoisted(() => ({
  setGlobalEnvVariables: vi.fn(),
  updateEnvironment: vi.fn(),
  setSelectedEnvironmentIndex: vi.fn(),
}))

vi.mock("~/newstore/environments", () => ({
  environmentsStore: {
    value: {
      selectedEnvironmentIndex: { type: "NO_ENV_SELECTED" },
    },
  },
  getCurrentEnvironment: () => ({
    id: "env-1",
    v: 2,
    name: "Test Env",
    variables: [],
  }),
  getEnvironment: () => ({
    id: "env-1",
    v: 2,
    name: "Test Env",
    variables: [],
  }),
  getGlobalVariables: () => [],
  setGlobalEnvVariables: envMocks.setGlobalEnvVariables,
  setSelectedEnvironmentIndex: envMocks.setSelectedEnvironmentIndex,
  updateEnvironment: envMocks.updateEnvironment,
}))

import { runPreRequestScript, runTestScript } from "@hoppscotch/js-sandbox/web"
import { createRESTNetworkRequestStream } from "~/helpers/network"
import { executedResponses$, runRESTRequest$ } from "~/helpers/RequestRunner"
import { getService } from "~/modules/dioc"
import { KernelInterceptorService } from "~/services/kernel-interceptor.service"

const interceptor = getService(KernelInterceptorService)

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const makeRESTTab = (overrides: Partial<HoppRequestDocument["request"]> = {}) =>
  ref({
    id: "tab-1",
    document: {
      type: "request" as const,
      request: {
        ...getDefaultRESTRequest(),
        endpoint: "https://api.example.com/items",
        method: "GET",
        ...overrides,
      },
      isDirty: false,
      response: null,
      testResults: null,
    },
  }) as unknown as Ref<HoppTab<HoppRequestDocument>>

const makeSuccessResponse = (
  tab: ReturnType<typeof makeRESTTab>
): HoppRESTResponse & { type: "success" } => ({
  type: "success",
  headers: [{ key: "content-type", value: "application/json" }],
  body: new TextEncoder().encode('{"ok":true}').buffer,
  statusCode: 200,
  statusText: "OK",
  meta: { responseSize: 11, responseDuration: 15 },
  req: tab.value.document.request,
})

describe("runRESTRequest$ cancellation lifecycle", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  test("cancelling during pre-request script aborts before network dispatch", async () => {
    const preScriptDeferred = createDeferred<E.Either<string, any>>()
    vi.mocked(runPreRequestScript).mockReturnValue(preScriptDeferred.promise)

    const tab = makeRESTTab({
      preRequestScript: "pw.env.set('a', '1')",
    })

    const [cancel, resultPromise] = runRESTRequest$(tab)
    cancel()

    preScriptDeferred.resolve(
      E.right({
        updatedEnvs: { global: [], selected: [], temp: [] },
        updatedCookies: null,
      })
    )

    const result = await resultPromise
    expect(result).toEqual(E.left("cancellation"))
    expect(createRESTNetworkRequestStream).not.toHaveBeenCalled()
    expect(tab.value.document.response).toBeNull()
  })

  test("cancelling during async Digest Auth preparation cancels the probe and skips network dispatch", async () => {
    const digestProbeDeferred = createDeferred<E.Either<any, any>>()
    const probeCancelSpy = vi.fn(async () => {
      digestProbeDeferred.resolve(E.left("cancellation"))
    })

    const executeSpy = vi.spyOn(interceptor, "execute").mockReturnValue({
      cancel: probeCancelSpy,
      response: digestProbeDeferred.promise,
    } as any)

    const tab = makeRESTTab({
      auth: {
        authActive: true,
        authType: "digest",
        username: "alice",
        password: "secret",
        realm: "",
        nonce: "",
        algorithm: "MD5",
        qop: "auth",
        nc: "00000001",
        cnonce: "",
        opaque: "",
        disableRetry: false,
      },
    })

    const [cancel, resultPromise] = runRESTRequest$(tab)

    // Wait until Digest Auth has started its initial 401 challenge probe.
    await vi.waitFor(() => expect(executeSpy).toHaveBeenCalledTimes(1))

    cancel()

    const result = await resultPromise
    expect(probeCancelSpy).toHaveBeenCalledTimes(1)
    expect(result).toEqual(E.left("cancellation"))
    expect(createRESTNetworkRequestStream).not.toHaveBeenCalled()
  })

  test("cancelling while createRESTNetworkRequestStream is resolving invokes cancelRun and returns cancellation", async () => {
    const streamCreateDeferred =
      createDeferred<[Subject<HoppRESTResponse>, () => void]>()
    const cancelRunSpy = vi.fn()
    const stream = new Subject<HoppRESTResponse>()

    vi.mocked(createRESTNetworkRequestStream).mockReturnValue(
      streamCreateDeferred.promise as any
    )

    const tab = makeRESTTab()
    const [cancel, resultPromise] = runRESTRequest$(tab)

    await vi.waitFor(() =>
      expect(createRESTNetworkRequestStream).toHaveBeenCalledTimes(1)
    )

    cancel()
    streamCreateDeferred.resolve([stream, cancelRunSpy])

    const result = await resultPromise
    expect(cancelRunSpy).toHaveBeenCalledTimes(1)
    expect(result).toEqual(E.left("cancellation"))
  })

  test("cancelling during network execution invokes cancelRun and ignores late stream emissions", async () => {
    const stream = new Subject<HoppRESTResponse>()
    const cancelRunSpy = vi.fn()
    vi.mocked(createRESTNetworkRequestStream).mockReturnValue([
      stream,
      cancelRunSpy,
    ] as any)

    const historyEvents: unknown[] = []
    const historySub = executedResponses$.subscribe((res) =>
      historyEvents.push(res)
    )

    const tab = makeRESTTab({
      testScript: "pw.test('ok', () => pw.expect(200).toBe(200))",
    })
    const [cancel, resultPromise] = runRESTRequest$(tab)
    const result = await resultPromise

    expect(E.isRight(result)).toBe(true)

    cancel()
    expect(cancelRunSpy).toHaveBeenCalledTimes(1)

    // Simulate a late response arriving on the stream after cancel.
    stream.next(makeSuccessResponse(tab))
    await Promise.resolve()

    expect(historyEvents).toHaveLength(0)
    expect(runTestScript).not.toHaveBeenCalled()
    expect(tab.value.document.response).toBeNull()
    expect(tab.value.document.testResults).toBeNull()

    historySub.unsubscribe()
  })

  test("cancelling during post-request script prevents committing response, testResults, and env updates", async () => {
    const stream = new Subject<HoppRESTResponse>()
    vi.mocked(createRESTNetworkRequestStream).mockReturnValue([
      stream,
      vi.fn(),
    ] as any)

    const postScriptDeferred = createDeferred<E.Either<string, any>>()
    vi.mocked(runTestScript).mockReturnValue(postScriptDeferred.promise)

    const tab = makeRESTTab({
      testScript: "pw.env.set('token', 'updated')",
    })
    const [cancel, resultPromise] = runRESTRequest$(tab)
    await resultPromise

    stream.next(makeSuccessResponse(tab))

    await vi.waitFor(() => expect(runTestScript).toHaveBeenCalledTimes(1))

    cancel()

    postScriptDeferred.resolve(
      E.right({
        tests: { descriptor: "root", expectResults: [], children: [] },
        envs: {
          global: [
            {
              key: "token",
              initialValue: "",
              currentValue: "updated",
              secret: false,
            },
          ],
          selected: [],
        },
        consoleEntries: [],
        updatedCookies: null,
      })
    )

    await new Promise((r) => setTimeout(r, 0))

    expect(tab.value.document.response).toBeNull()
    expect(tab.value.document.testResults).toBeNull()
    expect(envMocks.setGlobalEnvVariables).not.toHaveBeenCalled()
    expect(envMocks.updateEnvironment).not.toHaveBeenCalled()
  })

  test("completes normally and writes response and testResults when not cancelled", async () => {
    const stream = new Subject<HoppRESTResponse>()
    vi.mocked(createRESTNetworkRequestStream).mockReturnValue([
      stream,
      vi.fn(),
    ] as any)

    const tab = makeRESTTab()
    const [, resultPromise] = runRESTRequest$(tab)
    const result = await resultPromise

    expect(E.isRight(result)).toBe(true)

    const successRes = makeSuccessResponse(tab)
    stream.next(successRes)

    await vi.waitFor(() =>
      expect(tab.value.document.response).toEqual(successRes)
    )
    expect(tab.value.document.testResults).not.toBeNull()
    expect(tab.value.document.testResults?.scriptError).toBe(false)
  })
})
