/* eslint-disable vue/one-component-per-file */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestContainer } from "dioc/testing"
import { diocPlugin } from "dioc/vue"
import { createApp, defineComponent, h, ref, type App, type Ref } from "vue"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import {
  environmentsStore,
  setSelectedEnvironmentIndex,
} from "~/newstore/environments"
import { getService } from "~/modules/dioc"
import { CurrentValueService } from "~/services/current-environment-value.service"
import { SecretEnvironmentService } from "~/services/secret-environment.service"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"

// Capture the generated-code ref the component hands to useCodemirror.
const codegen = vi.hoisted(() => ({
  requestCode: null as null | Ref<unknown>,
}))
vi.mock("@composables/codemirror", async () => {
  return {
    useCodemirror: (_el: unknown, code: Ref<unknown>) => {
      codegen.requestCode = code
    },
  }
})
vi.mock("@composables/i18n", () => ({ useI18n: () => (key: string) => key }))
vi.mock("~/modules/i18n", () => ({
  __esModule: true,
  getI18n: () => (key: string) => key,
}))
vi.mock("~/composables/lens-actions", async () => {
  const { ref } = await import("vue")
  const icon = ref(null)
  return {
    useCopyResponse: () => ({ copyIcon: icon, copyResponse: () => {} }),
    useDownloadResponse: () => ({
      downloadIcon: icon,
      downloadResponse: () => {},
    }),
  }
})
vi.mock("~/composables/settings", async () => {
  const { ref } = await import("vue")
  return {
    useSetting: () => ref(false),
    useNestedSetting: () => ref(false),
  }
})
vi.mock("~/newstore/settings", async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, toggleNestedSetting: vi.fn() }
})
vi.mock("~/platform", () => ({
  platform: { analytics: { logEvent: vi.fn() } },
}))

import Codegen from "~/components/http/Codegen.vue"

const tick = () => new Promise((r) => setTimeout(r, 0))

const Stub = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
})

describe("http/Codegen environment reactivity", () => {
  let app: App | null = null
  let currentActiveTab: Ref<unknown>

  const env = (id: string, name: string, initial: string) => ({
    v: 2,
    id,
    name,
    variables: [
      { key: "probe", initialValue: initial, currentValue: "", secret: false },
    ],
  })

  beforeEach(() => {
    // Fresh local value stores for each test
    getService(SecretEnvironmentService)
    const currentValueService = getService(CurrentValueService)
    currentValueService.environments.clear()

    environmentsStore.dispatch({
      dispatcher: "replaceEnvironments",
      payload: {
        environments: [
          env("envA", "Env A", "dummy-a-initial"),
          env("envB", "Env B", "dummy-b-initial"),
        ],
      },
    })
    currentValueService.addEnvironment("envA", [
      {
        key: "probe",
        currentValue: "dummy-a-current",
        varIndex: 0,
        isSecret: false,
      },
    ])
    currentValueService.addEnvironment("envB", [
      {
        key: "probe",
        currentValue: "dummy-b-current",
        varIndex: 0,
        isSecret: false,
      },
    ])
    setSelectedEnvironmentIndex({ type: "MY_ENV", index: 0 })

    currentActiveTab = ref({
      document: {
        type: "request",
        request: {
          ...getDefaultRESTRequest(),
          endpoint: "https://example.invalid/<<probe>>",
          headers: [{ key: "X-Probe", value: "<<probe>>", active: true }],
        },
        inheritedProperties: {
          variables: [],
          auth: { inheritedAuth: { authType: "none", authActive: false } },
          headers: [],
        },
      },
    })
  })

  afterEach(() => {
    app?.unmount()
    app = null
    codegen.requestCode = null
  })

  const mount = () => {
    const container = new TestContainer()
    container.bindMock(WorkspaceTabsService, {
      currentActiveTab: currentActiveTab as any,
    })
    app = createApp(Codegen, {})
    app.use(diocPlugin, { container })
    app.directive("tippy", {})
    for (const name of [
      "tippy",
      "HoppSmartSelectWrapper",
      "HoppButtonSecondary",
      "HoppSmartItem",
      "HoppSmartPlaceholder",
      "icon-lucide-search",
    ])
      app.component(name, Stub)
    app.mount(document.createElement("div"))
  }

  const waitForCode = async (needle: string) => {
    const deadline = Date.now() + 3000
    while (Date.now() < deadline) {
      const value = await codegen.requestCode?.value
      if (typeof value === "string" && value.includes(needle)) return value
      await tick()
    }
    throw new Error(
      `generated code never contained "${needle}" (last: ${JSON.stringify(
        await codegen.requestCode?.value
      )})`
    )
  }

  it("regenerates the snippet when the selected environment changes", async () => {
    mount()

    await waitForCode("dummy-a-current")

    setSelectedEnvironmentIndex({ type: "MY_ENV", index: 1 })

    const code = await waitForCode("dummy-b-current")
    expect(code).toContain("https://example.invalid/dummy-b-current")
    expect(code).toContain("X-Probe: dummy-b-current")
  })

  it("regenerates the snippet when a current value changes in place", async () => {
    mount()

    await waitForCode("dummy-a-current")

    // Editing a current value only updates CurrentValueService; the
    // environments store is not dispatched for this change.
    getService(CurrentValueService).addEnvironment("envA", [
      {
        key: "probe",
        currentValue: "dummy-a-updated",
        varIndex: 0,
        isSecret: false,
      },
    ])

    const code = await waitForCode("dummy-a-updated")
    expect(code).toContain("https://example.invalid/dummy-a-updated")
    expect(code).toContain("X-Probe: dummy-a-updated")
  })
})
