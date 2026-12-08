import * as E from "fp-ts/Either"
import { TestContainer } from "dioc/testing"
import { beforeEach, describe, expect, test, vi } from "vitest"

vi.mock("~/modules/i18n", () => ({
  getI18n: () => (key: string) => key,
}))

const kernelMocks = vi.hoisted(() => ({
  relayExecute: vi.fn(),
  relayRequestToNativeAdapter: vi.fn(),
}))

vi.mock("~/kernel/relay", () => ({
  Relay: {
    execute: kernelMocks.relayExecute,
  },
}))

vi.mock("@hoppscotch/kernel", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hoppscotch/kernel")>()
  return {
    ...actual,
    relayRequestToNativeAdapter: kernelMocks.relayRequestToNativeAdapter,
  }
})

vi.mock("~/helpers/functional/process-request", () => ({
  preProcessRelayRequest: (req: any) => req,
  postProcessRelayRequest: (req: any) => req,
}))

vi.mock("~/components/settings/InterceptorErrorPlaceholder.vue", () => ({
  default: {},
}))

vi.mock("~/components/settings/Native.vue", () => ({
  default: {},
}))

import { fetchInitialDigestAuthInfo } from "~/helpers/auth/digest"
import { getService } from "~/modules/dioc"
import { NativeKernelInterceptorService } from "~/platform/std/kernel-interceptors/native"
import { KernelInterceptorNativeStore } from "~/platform/std/kernel-interceptors/native/store"
import { CookieJarService } from "~/services/cookie-jar.service"
import { KernelInterceptorService } from "~/services/kernel-interceptor.service"

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const sampleRelayRequest = {
  id: 1,
  url: "https://api.example.com/protected",
  method: "GET" as const,
  version: "HTTP/1.1" as const,
  headers: {},
}

describe("NativeKernelInterceptorService & Digest Auth initialization cancellation", () => {
  let container: TestContainer
  let nativeInterceptor: NativeKernelInterceptorService

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    container = new TestContainer()
    container.bindMock(KernelInterceptorNativeStore, {
      completeRequest: (req: any) => req,
    } as any)
  })

  test("retains cancellation when aborted during cookie jar hydration before Relay.execute exists", async () => {
    const cookieHydration = createDeferred<void>()

    container.bindMock(CookieJarService, {
      applyCookiesToRequest: vi.fn(() => cookieHydration.promise),
      captureResponseCookies: vi.fn(),
    } as any)

    nativeInterceptor = container.bind(NativeKernelInterceptorService)

    const exec = nativeInterceptor.execute(sampleRelayRequest as any)
    await exec.cancel()

    cookieHydration.resolve()
    const result = await exec.response

    expect(E.isLeft(result)).toBe(true)
    expect(kernelMocks.relayExecute).not.toHaveBeenCalled()
  })

  test("retains cancellation when aborted during relayRequestToNativeAdapter setup", async () => {
    const adapterDeferred = createDeferred<any>()
    kernelMocks.relayRequestToNativeAdapter.mockReturnValue(
      adapterDeferred.promise
    )

    container.bindMock(CookieJarService, {
      applyCookiesToRequest: vi.fn(async () => {}),
      captureResponseCookies: vi.fn(),
    } as any)

    nativeInterceptor = container.bind(NativeKernelInterceptorService)

    const exec = nativeInterceptor.execute(sampleRelayRequest as any)
    await vi.waitFor(() =>
      expect(kernelMocks.relayRequestToNativeAdapter).toHaveBeenCalledTimes(1)
    )

    await exec.cancel()
    adapterDeferred.resolve(sampleRelayRequest)

    const result = await exec.response
    expect(E.isLeft(result)).toBe(true)
    expect(kernelMocks.relayExecute).not.toHaveBeenCalled()
  })

  test("fetchInitialDigestAuthInfo aborts cleanly during NativeKernelInterceptorService setup", async () => {
    const cookieHydration = createDeferred<void>()

    container.bindMock(CookieJarService, {
      applyCookiesToRequest: vi.fn(() => cookieHydration.promise),
      captureResponseCookies: vi.fn(),
    } as any)

    nativeInterceptor = container.bind(NativeKernelInterceptorService)

    const interceptorService = getService(KernelInterceptorService)
    vi.spyOn(interceptorService, "execute").mockImplementation((req) =>
      nativeInterceptor.execute(req)
    )

    const controller = new AbortController()
    const digestPromise = fetchInitialDigestAuthInfo(
      "https://api.example.com/protected",
      "GET",
      controller.signal
    )

    controller.abort()

    await expect(digestPromise).rejects.toThrow("cancellation")

    cookieHydration.resolve()
    await Promise.resolve()

    expect(kernelMocks.relayExecute).not.toHaveBeenCalled()
  })
})
