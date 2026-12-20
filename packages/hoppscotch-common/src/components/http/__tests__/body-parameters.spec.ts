/* eslint-disable vue/one-component-per-file */
import type { HoppRESTReqBody } from "@hoppscotch/data"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type PropType,
} from "vue"

vi.mock("vuedraggable-es", () => ({
  default: defineComponent({
    name: "DraggableStub",
    props: {
      modelValue: {
        type: Array as PropType<unknown[]>,
        default: () => [],
      },
    },
    setup(props, { slots }) {
      return () =>
        h(
          "div",
          props.modelValue.map((element, index) =>
            slots.item?.({ element, index })
          )
        )
    },
  }),
}))

vi.mock("@composables/i18n", () => ({
  useI18n: () => (key: string) => key,
}))

vi.mock("@composables/toast", () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}))

vi.mock("@composables/theming", () => ({
  useColorMode: () => ({ value: "dark" }),
}))

vi.mock("~/composables/codemirror", () => ({
  useCodemirror: vi.fn(),
}))

vi.mock("~/composables/settings", async () => {
  const { ref: vueRef } = await import("vue")
  return {
    useNestedSetting: () => vueRef(false),
  }
})

vi.mock("~/newstore/settings", () => ({
  toggleNestedSetting: vi.fn(),
}))

vi.mock("~/helpers/editor/linting/rawKeyValue", () => ({
  default: () => [],
}))

import BodyParameters from "~/components/http/BodyParameters.vue"

type MultipartBody = HoppRESTReqBody & { contentType: "multipart/form-data" }

const SlotStub = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
})

const ButtonStub = defineComponent({
  props: {
    title: {
      type: String,
      default: "",
    },
  },
  emits: ["click"],
  setup: (props, { emit }) => {
    return () =>
      h("button", {
        type: "button",
        title: props.title,
        onClick: (event: MouseEvent) => emit("click", event),
      })
  },
})

const EnvInputStub = defineComponent({
  props: {
    modelValue: {
      type: String,
      default: undefined,
    },
    placeholder: {
      type: String,
      default: "",
    },
  },
  emits: ["update:modelValue", "change"],
  setup: (props, { emit }) => {
    return () =>
      h("input", {
        value: props.modelValue ?? "",
        placeholder: props.placeholder,
        onInput: (event: Event) => {
          const value = (event.target as HTMLInputElement).value
          emit("update:modelValue", value)
          emit("change", value)
        },
      })
  },
})

const flushUpdates = async () => {
  await nextTick()
  await nextTick()
}

const setInputValue = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

describe("BodyParameters", () => {
  let app: App | null = null
  let container: HTMLDivElement | null = null

  const mountBodyParameters = (initialBody: MultipartBody) => {
    const body = ref<MultipartBody>(initialBody)
    const updates: MultipartBody[] = []

    const Wrapper = defineComponent({
      setup() {
        return () =>
          h(BodyParameters, {
            modelValue: body.value,
            envs: [],
            "onUpdate:modelValue": (val: MultipartBody) => {
              body.value = val
              updates.push(val)
            },
          })
      },
    })

    container = document.createElement("div")
    document.body.appendChild(container)

    app = createApp(Wrapper)
    app.directive("tippy", {})
    app.component("HoppSmartCheckbox", SlotStub)
    app.component("HoppSmartFileChip", SlotStub)
    app.component("HoppSmartPlaceholder", SlotStub)
    app.component("HoppButtonSecondary", ButtonStub)
    app.component("SmartEnvInput", EnvInputStub)
    app.mount(container)

    return { body, updates, root: container }
  }

  afterEach(() => {
    app?.unmount()
    app = null
    container?.remove()
    container = null
  })

  it("omits contentType on initial row updates for key and value", async () => {
    const { body, updates, root } = mountBodyParameters({
      contentType: "multipart/form-data",
      body: [],
    })

    const firstRow = root.querySelector(".draggable-content")
    expect(firstRow).not.toBeNull()

    const inputs = firstRow!.querySelectorAll("input:not([type='file'])")
    setInputValue(inputs[0] as HTMLInputElement, "test")
    await flushUpdates()

    const updatedFirstRow = root.querySelector(".draggable-content")
    const updatedInputs = updatedFirstRow!.querySelectorAll(
      "input:not([type='file'])"
    )
    setInputValue(updatedInputs[1] as HTMLInputElement, "dummy")
    await flushUpdates()

    expect(updates.length).toBeGreaterThan(0)
    expect(body.value.body).toEqual([
      {
        key: "test",
        value: "dummy",
        active: true,
        isFile: false,
      },
    ])
    expect("contentType" in body.value.body[0]).toBe(false)
  })

  it("toggles active state without adding an undefined contentType key", async () => {
    const { body, root } = mountBodyParameters({
      contentType: "multipart/form-data",
      body: [
        {
          key: "field",
          value: "val",
          active: true,
          isFile: false,
        },
      ],
    })

    const toggleButton = root.querySelector(
      'button[title="action.turn_off"]'
    ) as HTMLButtonElement | null
    expect(toggleButton).not.toBeNull()

    toggleButton!.click()
    await flushUpdates()

    expect(body.value.body[0]).toEqual({
      key: "field",
      value: "val",
      active: false,
      isFile: false,
    })
    expect("contentType" in body.value.body[0]).toBe(false)
  })

  it("preserves explicit contentType and strips it when cleared", async () => {
    const { body, root } = mountBodyParameters({
      contentType: "multipart/form-data",
      showIndividualContentType: true,
      body: [
        {
          key: "payload",
          value: "{}",
          active: true,
          isFile: false,
        },
      ],
    })

    const getContentTypeInput = () => {
      const firstRow = root.querySelector(".draggable-content")!
      const inputs = firstRow.querySelectorAll("input:not([type='file'])")
      return inputs[2] as HTMLInputElement
    }

    setInputValue(getContentTypeInput(), "application/json")
    await flushUpdates()

    expect(body.value.body[0].contentType).toBe("application/json")

    setInputValue(getContentTypeInput(), "")
    await flushUpdates()

    expect("contentType" in body.value.body[0]).toBe(false)
  })

  it("omits contentType when attaching a file via setRequestAttachment", async () => {
    const { body, root } = mountBodyParameters({
      contentType: "multipart/form-data",
      body: [
        {
          key: "upload",
          value: "",
          active: true,
          isFile: false,
        },
      ],
    })

    const file = new File(["hello"], "hello.txt", { type: "text/plain" })
    const fileInput = root.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement
    Object.defineProperty(fileInput, "files", {
      value: [file],
      configurable: true,
    })

    fileInput.dispatchEvent(new Event("change", { bubbles: true }))
    await flushUpdates()

    expect(body.value.body[0].isFile).toBe(true)
    expect(body.value.body[0].value).toEqual([file])
    expect("contentType" in body.value.body[0]).toBe(false)
  })
})
