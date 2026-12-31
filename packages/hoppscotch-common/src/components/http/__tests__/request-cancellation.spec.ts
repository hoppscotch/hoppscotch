/* eslint-disable vue/one-component-per-file */
import * as E from "fp-ts/Either"
import { Subject } from "rxjs"
import { TestContainer } from "dioc/testing"
import { diocPlugin } from "dioc/vue"
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Ref,
} from "vue"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}))

const actionHandlers = vi.hoisted(
  () => new Map<string, (...args: any[]) => void>()
)

vi.mock("@composables/i18n", () => ({
  useI18n: () => (key: string) => key,
}))
vi.mock("~/composables/i18n", () => ({
  useI18n: () => (key: string) => key,
}))
vi.mock("@composables/toast", () => ({
  useToast: () => toastMocks,
}))
vi.mock("~/composables/toast", () => ({
  useToast: () => toastMocks,
}))
vi.mock("@composables/settings", () => ({
  useSetting: () => ref(false),
}))
vi.mock("@composables/stream", async () => {
  const { ref } = await import("vue")
  return {
    useReadonlyStream: (_stream: unknown, initial: unknown) => ref(initial),
    useStreamSubscriber: () => ({
      subscribeToStream: (
        stream: Subject<any>,
        next?: (v: any) => void,
        error?: (e: unknown) => void,
        complete?: () => void
      ) => stream.subscribe({ next, error, complete }),
    }),
  }
})
vi.mock("~/composables/stream", () => ({
  useStreamSubscriber: () => ({
    subscribeToStream: (
      stream: Subject<any>,
      next?: (v: any) => void,
      error?: (e: unknown) => void,
      complete?: () => void
    ) => stream.subscribe({ next, error, complete }),
  }),
}))
vi.mock("~/helpers/actions", () => ({
  defineActionHandler: (name: string, fn: (...args: any[]) => void) => {
    actionHandlers.set(name, fn)
  },
  invokeAction: vi.fn(),
}))
vi.mock("~/helpers/RequestRunner", () => ({
  runRESTRequest$: vi.fn(),
}))
vi.mock("~/helpers/backend/GQLClient", () => ({
  runMutation: vi.fn(),
}))
vi.mock("~/helpers/backend/graphql", () => ({
  UpdateRequestDocument: {},
}))
vi.mock("~/helpers/platformutils", () => ({
  getPlatformSpecialKey: () => "Ctrl",
}))
vi.mock("~/newstore/collections", () => ({
  editRESTRequest: vi.fn(),
}))
vi.mock("~/newstore/history", () => ({
  restHistory$: new Subject(),
}))
vi.mock("~/platform", () => ({
  platform: {
    auth: {
      getCurrentUserStream: () => ({
        subscribe: () => ({ unsubscribe() {} }),
      }),
      getCurrentUser: () => null,
    },
  },
}))
vi.mock("~/helpers/handleTokenValidation", () => ({
  handleTokenValidation: vi.fn(async () => true),
}))
vi.mock("~/helpers/utils/environments", () => ({
  transformRequestVariablesToAggregateEnv: () => [],
}))
vi.mock("~/helpers/tab/type-converter", () => ({
  convertRESTToGQL: (doc: any) => ({
    type: "gql-request",
    request: { name: doc.request.name, url: doc.request.endpoint },
    response: [],
    isDirty: false,
  }),
  convertGQLToREST: (doc: any) => doc,
}))

import HttpRequest from "~/components/http/Request.vue"
import EmbedsRequest from "~/components/embeds/Request.vue"
import { runRESTRequest$ } from "~/helpers/RequestRunner"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import { switchActiveTabToGQL } from "~/helpers/tab/protocol-switch"
import type { HoppRequestDocument } from "~/helpers/tab/document"
import type { HoppRESTResponse } from "~/helpers/types/HoppRESTResponse"
import { InspectionService } from "~/services/inspection"
import { KernelInterceptorService } from "~/services/kernel-interceptor.service"
import type { HoppTab } from "~/services/tab"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import { WorkspaceService } from "~/services/workspace.service"

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const Stub = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
})

const SendButtonStub = defineComponent({
  props: {
    label: { type: String, default: "" },
  },
  emits: ["click"],
  setup: (props, { emit }) => {
    return () =>
      h(
        "button",
        {
          id: "send",
          onClick: () => emit("click"),
        },
        props.label
      )
  },
})

const SmartEnvInputStub = defineComponent({
  props: {
    modelValue: { type: String, default: "" },
  },
  emits: ["update:modelValue", "enter", "paste"],
  setup: (props, { emit }) => {
    return () =>
      h("input", {
        id: "url-input",
        value: props.modelValue,
        onKeydown: (e: KeyboardEvent) => {
          if (e.key === "Enter") emit("enter")
        },
      })
  },
})

const makeRESTTab = (id = "tab-1"): Ref<HoppTab<HoppRequestDocument>> =>
  ref({
    id,
    document: {
      type: "request" as const,
      request: {
        ...getDefaultRESTRequest(),
        endpoint: "https://api.example.com/data",
        method: "GET",
      },
      isDirty: false,
      response: null,
      testResults: null,
    },
  }) as unknown as Ref<HoppTab<HoppRequestDocument>>

describe("REST Request component cancellation", () => {
  let app: App | null = null
  let container: TestContainer
  let activeTabs: Ref<HoppTab<any>[]>
  let currentActiveTab: Ref<HoppTab<any> | undefined>

  const mountComponent = (
    component: any,
    props: Record<string, unknown>
  ): HTMLDivElement => {
    const rootEl = document.createElement("div")
    app = createApp(component, props)
    app.use(diocPlugin, { container })
    app.directive("tippy", {})
    app.component("HoppButtonPrimary", SendButtonStub)
    app.component("SmartEnvInput", SmartEnvInputStub)
    for (const name of [
      "HoppSmartSelectWrapper",
      "HoppSmartItem",
      "HoppButtonSecondary",
      "HttpImportCurl",
      "HttpCodegenModal",
      "CollectionsSaveRequest",
      "tippy",
    ]) {
      app.component(name, Stub)
    }
    app.mount(rootEl)
    return rootEl
  }

  beforeEach(() => {
    vi.clearAllMocks()
    actionHandlers.clear()

    activeTabs = ref([])
    currentActiveTab = ref(undefined)

    container = new TestContainer()
    container.bindMock(KernelInterceptorService, {
      current: ref({ id: "browser" }) as any,
    })
    container.bindMock(InspectionService, {
      getResultViewFor: () => ref([]),
    } as any)
    container.bindMock(WorkspaceService, {
      currentWorkspace: ref({ type: "personal" }),
    } as any)
    container.bindMock(WorkspaceTabsService, {
      currentTabID: ref("tab-1"),
      currentActiveTab,
      getActiveTabs: () => activeTabs,
      setProtocolDraft: vi.fn(),
      getProtocolDraft: vi.fn(),
      updateTab: vi.fn(),
    } as any)
  })

  afterEach(() => {
    app?.unmount()
    app = null
  })

  test("stores cancelFunction synchronously and cancels pending run without reporting script_fail", async () => {
    const tab = makeRESTTab("tab-1")
    activeTabs.value = [tab.value]
    currentActiveTab.value = tab.value

    const streamDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const runnerCancel = vi.fn(() => {
      streamDeferred.resolve(E.left("cancellation"))
    })

    vi.mocked(runRESTRequest$).mockReturnValue([
      runnerCancel,
      streamDeferred.promise,
    ])

    const el = mountComponent(HttpRequest, {
      modelValue: tab.value,
      "onUpdate:modelValue": (val: any) => {
        tab.value = val
      },
    })

    const sendBtn = el.querySelector("#send") as HTMLButtonElement
    sendBtn.click()
    await nextTick()

    expect(typeof tab.value.document.cancelFunction).toBe("function")
    expect(sendBtn.textContent).toBe("action.cancel")

    sendBtn.click()
    await streamDeferred.promise
    await nextTick()

    expect(runnerCancel).toHaveBeenCalledTimes(1)
    expect(toastMocks.error).not.toHaveBeenCalled()
    expect(tab.value.document.response).toBeNull()
    expect(tab.value.document.testResults?.scriptError).toBe(false)
    expect(sendBtn.textContent).toBe("action.send")
  })

  test("request.send-cancel shortcut cancels a pending run without triggering script_fail", async () => {
    const tab = makeRESTTab("tab-1")
    activeTabs.value = [tab.value]
    currentActiveTab.value = tab.value

    const streamDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const runnerCancel = vi.fn(() => {
      streamDeferred.resolve(E.left("cancellation"))
    })

    vi.mocked(runRESTRequest$).mockReturnValue([
      runnerCancel,
      streamDeferred.promise,
    ])

    mountComponent(HttpRequest, {
      modelValue: tab.value,
      "onUpdate:modelValue": (val: any) => {
        tab.value = val
      },
    })

    const sendCancelHandler = actionHandlers.get("request.send-cancel")
    expect(sendCancelHandler).toBeDefined()

    sendCancelHandler!()
    await nextTick()
    sendCancelHandler!()

    await streamDeferred.promise
    await nextTick()

    expect(runnerCancel).toHaveBeenCalledTimes(1)
    expect(toastMocks.error).not.toHaveBeenCalled()
    expect(tab.value.document.response).toBeNull()
  })

  test("cancelled first request does not overwrite a newer request's response or cancelFunction", async () => {
    const tab = makeRESTTab("tab-1")
    activeTabs.value = [tab.value]
    currentActiveTab.value = tab.value

    const firstDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const firstCancel = vi.fn()

    const secondStream = new Subject<HoppRESTResponse>()
    const secondCancel = vi.fn()

    vi.mocked(runRESTRequest$)
      .mockReturnValueOnce([firstCancel, firstDeferred.promise])
      .mockReturnValueOnce([secondCancel, Promise.resolve(E.right(secondStream))])

    const el = mountComponent(HttpRequest, {
      modelValue: tab.value,
      "onUpdate:modelValue": (val: any) => {
        tab.value = val
      },
    })

    const sendBtn = el.querySelector("#send") as HTMLButtonElement

    // Start run 1, cancel while pending, then immediately start run 2.
    sendBtn.click()
    await nextTick()
    sendBtn.click()
    await nextTick()

    expect(firstCancel).toHaveBeenCalledTimes(1)

    sendBtn.click()
    await nextTick()
    await Promise.resolve()

    const newerResponse: HoppRESTResponse = {
      type: "success",
      headers: [],
      body: new ArrayBuffer(0),
      statusCode: 200,
      statusText: "OK",
      meta: { responseSize: 0, responseDuration: 5 },
      req: tab.value.document.request,
    }
    secondStream.next(newerResponse)
    await nextTick()

    // Now let run 1 settle as cancelled after run 2 already committed.
    firstDeferred.resolve(E.left("cancellation"))
    await firstDeferred.promise
    await nextTick()

    expect(toastMocks.error).not.toHaveBeenCalled()
    expect(tab.value.document.response).toEqual(newerResponse)
  })

  test("unmounting a removed tab cancels the active request", async () => {
    const tab = makeRESTTab("tab-1")
    activeTabs.value = [tab.value]
    currentActiveTab.value = tab.value

    const streamDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const runnerCancel = vi.fn(() => {
      streamDeferred.resolve(E.left("cancellation"))
    })

    vi.mocked(runRESTRequest$).mockReturnValue([
      runnerCancel,
      streamDeferred.promise,
    ])

    const el = mountComponent(HttpRequest, {
      modelValue: tab.value,
      "onUpdate:modelValue": (val: any) => {
        tab.value = val
      },
    })

    ;(el.querySelector("#send") as HTMLButtonElement).click()
    await nextTick()

    // Remove the tab and unmount the component (tab close).
    activeTabs.value = []
    app?.unmount()
    app = null

    await streamDeferred.promise
    await nextTick()

    expect(runnerCancel).toHaveBeenCalledTimes(1)
    expect(toastMocks.error).not.toHaveBeenCalled()
  })

  test("switching from REST to GraphQL cancels active run and prevents stale REST updates", async () => {
    const tab = makeRESTTab("tab-1")
    activeTabs.value = [tab.value]
    currentActiveTab.value = tab.value

    const stream = new Subject<HoppRESTResponse>()
    const runnerCancel = vi.fn(() => {
      stream.next({
        type: "interceptor_error",
        req: tab.value.document.request,
        error: "cancellation" as any,
      })
      stream.complete()
    })

    vi.mocked(runRESTRequest$).mockReturnValue([
      runnerCancel,
      Promise.resolve(E.right(stream)),
    ])

    const el = mountComponent(HttpRequest, {
      modelValue: tab.value,
      "onUpdate:modelValue": (val: any) => {
        tab.value = val
      },
    })

    ;(el.querySelector("#send") as HTMLButtonElement).click()
    await nextTick()
    await Promise.resolve()

    const switched = switchActiveTabToGQL({
      tabs: container.bind(WorkspaceTabsService),
      gqlTabConn: { cleanupTab: vi.fn() } as any,
      scrollService: { cleanupScrollForTab: vi.fn() } as any,
    })

    expect(switched).toBe(true)
    expect(runnerCancel).toHaveBeenCalledTimes(1)
    expect(tab.value.document.type).toBe("gql-request")
    expect(tab.value.document.response).toEqual([])
  })

  test("embedded REST request handles cancellation without script_fail and preserves normal sends", async () => {
    const tab = makeRESTTab("embed-tab")
    const streamDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const runnerCancel = vi.fn(() => {
      streamDeferred.resolve(E.left("cancellation"))
    })

    const successStream = new Subject<HoppRESTResponse>()

    vi.mocked(runRESTRequest$)
      .mockReturnValueOnce([runnerCancel, streamDeferred.promise])
      .mockReturnValueOnce([vi.fn(), Promise.resolve(E.right(successStream))])

    const el = mountComponent(EmbedsRequest, {
      modelTab: tab.value,
      sharedRequestURL: "https://hopp.sh/r/123",
      "onUpdate:modelTab": (val: any) => {
        tab.value = val
      },
    })

    const sendBtn = el.querySelector("#send") as HTMLButtonElement

    // Cancel pending embedded request.
    sendBtn.click()
    await nextTick()
    sendBtn.click()
    await streamDeferred.promise
    await nextTick()

    expect(runnerCancel).toHaveBeenCalledTimes(1)
    expect(toastMocks.error).not.toHaveBeenCalled()
    expect(tab.value.document.response).toBeNull()
    expect(sendBtn.textContent).toBe("action.send")

    // Subsequent embedded request succeeds normally.
    sendBtn.click()
    await nextTick()
    await Promise.resolve()

    const okResponse: HoppRESTResponse = {
      type: "success",
      headers: [],
      body: new ArrayBuffer(0),
      statusCode: 200,
      statusText: "OK",
      meta: { responseSize: 0, responseDuration: 8 },
      req: tab.value.document.request,
    }
    successStream.next(okResponse)
    successStream.complete()
    await nextTick()

    expect(tab.value.document.response).toEqual(okResponse)
    expect(sendBtn.textContent).toBe("action.send")
  })

  test("pressing Enter while a REST request is in flight cancels the first run and prevents stale overwrite", async () => {
    const tab = makeRESTTab("tab-1")
    activeTabs.value = [tab.value]
    currentActiveTab.value = tab.value

    const firstStream = new Subject<HoppRESTResponse>()
    const firstCancel = vi.fn()

    const secondStream = new Subject<HoppRESTResponse>()
    const secondCancel = vi.fn()

    vi.mocked(runRESTRequest$)
      .mockReturnValueOnce([firstCancel, Promise.resolve(E.right(firstStream))])
      .mockReturnValueOnce([secondCancel, Promise.resolve(E.right(secondStream))])

    const el = mountComponent(HttpRequest, {
      modelValue: tab.value,
      "onUpdate:modelValue": (val: any) => {
        tab.value = val
      },
    })

    const urlInput = el.querySelector("#url-input") as HTMLInputElement
    const sendBtn = el.querySelector("#send") as HTMLButtonElement

    sendBtn.click()
    await nextTick()
    await Promise.resolve()

    // Press Enter in the URL field while the first run is still in flight.
    urlInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }))
    await nextTick()
    await Promise.resolve()

    expect(firstCancel).toHaveBeenCalledTimes(1)
    expect(secondCancel).not.toHaveBeenCalled()

    const newerResponse: HoppRESTResponse = {
      type: "success",
      headers: [],
      body: new ArrayBuffer(0),
      statusCode: 201,
      statusText: "Created",
      meta: { responseSize: 0, responseDuration: 4 },
      req: tab.value.document.request,
    }
    secondStream.next(newerResponse)
    await nextTick()

    // Late emission on the superseded first stream must not overwrite run 2.
    const staleResponse: HoppRESTResponse = {
      type: "success",
      headers: [],
      body: new ArrayBuffer(0),
      statusCode: 500,
      statusText: "Stale",
      meta: { responseSize: 0, responseDuration: 99 },
      req: tab.value.document.request,
    }
    firstStream.next(staleResponse)
    await nextTick()

    expect(tab.value.document.response).toEqual(newerResponse)
  })

  test("embedded REST request keeps newer run loading and cancel handle when older cancelled run resolves later", async () => {
    const tab = makeRESTTab("embed-tab")

    const firstDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const firstCancel = vi.fn()

    const secondDeferred = createDeferred<
      E.Either<"script_fail" | "cancellation", Subject<HoppRESTResponse>>
    >()
    const secondCancel = vi.fn(() => {
      secondDeferred.resolve(E.left("cancellation"))
    })

    vi.mocked(runRESTRequest$)
      .mockReturnValueOnce([firstCancel, firstDeferred.promise])
      .mockReturnValueOnce([secondCancel, secondDeferred.promise])

    const el = mountComponent(EmbedsRequest, {
      modelTab: tab.value,
      sharedRequestURL: "https://hopp.sh/r/123",
      "onUpdate:modelTab": (val: any) => {
        tab.value = val
      },
    })

    const sendBtn = el.querySelector("#send") as HTMLButtonElement

    // Start run A, cancel it while pending, then immediately start run B.
    sendBtn.click()
    await nextTick()
    sendBtn.click()
    await nextTick()
    expect(firstCancel).toHaveBeenCalledTimes(1)

    sendBtn.click()
    await nextTick()
    expect(sendBtn.textContent).toBe("action.cancel")

    // Older run A resolves as cancelled after run B has already started.
    firstDeferred.resolve(E.left("cancellation"))
    await firstDeferred.promise
    await nextTick()

    // Run B must still show Cancel and remain cancellable.
    expect(sendBtn.textContent).toBe("action.cancel")
    sendBtn.click()
    await secondDeferred.promise
    await nextTick()

    expect(secondCancel).toHaveBeenCalledTimes(1)
    expect(toastMocks.error).not.toHaveBeenCalled()
    expect(sendBtn.textContent).toBe("action.send")
  })

  test("embedded REST request retains cancel handle during post-request script until onComplete", async () => {
    const tab = makeRESTTab("embed-tab")

    const stream = new Subject<HoppRESTResponse>()
    const runnerCancel = vi.fn()

    vi.mocked(runRESTRequest$).mockReturnValueOnce([
      runnerCancel,
      Promise.resolve(E.right(stream)),
    ])

    const el = mountComponent(EmbedsRequest, {
      modelTab: tab.value,
      sharedRequestURL: "https://hopp.sh/r/123",
      "onUpdate:modelTab": (val: any) => {
        tab.value = val
      },
    })

    const sendBtn = el.querySelector("#send") as HTMLButtonElement

    sendBtn.click()
    await nextTick()
    await Promise.resolve()

    const okResponse: HoppRESTResponse = {
      type: "success",
      headers: [],
      body: new ArrayBuffer(0),
      statusCode: 200,
      statusText: "OK",
      meta: { responseSize: 0, responseDuration: 5 },
      req: tab.value.document.request,
    }
    stream.next(okResponse)
    stream.complete()
    await nextTick()

    // Unmounting while post-request script is still running must still cancel the run.
    app?.unmount()
    app = null
    expect(runnerCancel).toHaveBeenCalledTimes(1)
  })

  test("embedded REST request older onComplete does not clear newer request cancel handle", async () => {
    const tab = makeRESTTab("embed-tab")

    const firstStream = new Subject<HoppRESTResponse>()
    const firstCancel = vi.fn()
    let firstOptions:
      | { isolatedEnvs?: boolean; onComplete?: () => void }
      | undefined

    const secondStream = new Subject<HoppRESTResponse>()
    const secondCancel = vi.fn()

    vi.mocked(runRESTRequest$)
      .mockImplementationOnce((_tab, opts) => {
        firstOptions = opts
        return [firstCancel, Promise.resolve(E.right(firstStream))]
      })
      .mockImplementationOnce((_tab, _opts) => [
        secondCancel,
        Promise.resolve(E.right(secondStream)),
      ])

    const el = mountComponent(EmbedsRequest, {
      modelTab: tab.value,
      sharedRequestURL: "https://hopp.sh/r/123",
      "onUpdate:modelTab": (val: any) => {
        tab.value = val
      },
    })

    const sendBtn = el.querySelector("#send") as HTMLButtonElement

    // Run 1 finishes network stream ("success"), leaving post-request script pending.
    sendBtn.click()
    await nextTick()
    await Promise.resolve()

    firstStream.next({
      type: "success",
      headers: [],
      body: new ArrayBuffer(0),
      statusCode: 200,
      statusText: "OK",
      meta: { responseSize: 0, responseDuration: 5 },
      req: tab.value.document.request,
    })
    firstStream.complete()
    await nextTick()

    // Start Run 2 on the same component while Run 1's post-request script has not finished.
    sendBtn.click()
    await nextTick()
    await Promise.resolve()
    expect(firstCancel).toHaveBeenCalledTimes(1)

    // Older Run 1 finishing later must not clear Run 2's cancel handle.
    firstOptions?.onComplete?.()
    app?.unmount()
    app = null
    expect(secondCancel).toHaveBeenCalledTimes(1)
  })
})
