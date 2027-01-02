/* eslint-disable vue/one-component-per-file */
import {
  isRESTRequest,
  makeCollection,
  makeHoppRESTResponseOriginalRequest,
} from "@hoppscotch/data"
import type { Editor } from "@tiptap/vue-3"
import { TestContainer } from "dioc/testing"
import { diocPlugin } from "dioc/vue"
import { left, right } from "fp-ts/Either"
import { cloneDeep } from "lodash-es"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  shallowReadonly,
  type App,
  type VNode,
} from "vue"
import { createI18n } from "vue-i18n"
import MarkdownEditor from "~/components/collections/documentation/MarkdownEditor.vue"
import RequestEmbed from "~/components/embeds/index.vue"
import RequestOptions from "~/components/http/RequestOptions.vue"
import RequestTab from "~/components/http/RequestTab.vue"
import { TeamAccessRole, type GetMyTeamsQuery } from "~/helpers/backend/graphql"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import type { HoppRequestDocument } from "~/helpers/tab/document"
import TeamListAdapter from "~/helpers/teams/TeamListAdapter"
import { getSingleRequest } from "~/helpers/teams/TeamRequest"
import {
  editRESTRequest,
  getRESTCollection,
  saveRESTRequestAs,
  setRESTCollections,
} from "~/newstore/collections"
import type { HoppTab } from "~/services/tab"
import { WorkspaceService } from "~/services/workspace.service"
import en from "../../../../locales/en.json"

vi.mock("~/helpers/actions", () => ({ defineActionHandler: () => {} }))
vi.mock("~/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/platform")>()),
  platform: {},
}))
vi.mock("~/helpers/teams/TeamRequest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/helpers/teams/TeamRequest")>()),
  getSingleRequest: vi.fn(),
}))
vi.mock("~/modules/i18n", () => ({
  getI18n: () => (key: string) => key,
  APP_LANGUAGES: [],
}))

const documentation = [
  "# API guide",
  "",
  "გამარჯობა __reader__ and `GET`.",
  "",
  '[**API reference**](https://example.test/api?version=2#auth "Authentication guide")',
  "",
  '![Request flow diagram](https://example.test/flow.png "Request flow")',
  "",
  "- First item",
  "  1. Nested step",
  "     - Nested detail",
  "- Second item",
  "",
  "- [x] Parent task",
  "  - [ ] Nested task",
  "",
  "| Field | Value | Count |",
  "| :--- | :---: | ---: |",
  "| status | ready | 42 |",
  "",
  "```json",
  '{"ok":true}',
  "```",
].join("\n")

describe("REST request documentation", () => {
  let app: App | undefined
  let host: HTMLDivElement
  const request = ref(getDefaultRESTRequest())
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    fallbackLocale: "en",
    missingWarn: false,
    fallbackWarn: false,
    messages: {
      en,
      fr: {
        documentation: {
          add_request_description: "Ajouter une description",
          editor: {
            bold: "Gras",
            bold_short: "G",
            visual_field: "Éditeur visuel de documentation",
          },
        },
      },
    },
  })

  function mountView(render: () => VNode, container?: TestContainer) {
    app = createApp({ setup: () => render })
    // Stub tab chrome and inactive tabs. The editor and its binding are real.
    app.component("HoppSmartTabs", (props: { modelValue: string }, { slots }) =>
      h("div", { "data-option": props.modelValue }, slots.default?.())
    )
    app.component("HoppSmartTab", (props: { id: string }, { slots }) =>
      h("div", { "data-tab": props.id }, slots.default?.())
    )
    app.component(
      "AppPaneLayout",
      defineComponent({
        props: { primaryOnly: Boolean },
        setup:
          (props, { slots }) =>
          () =>
            h(
              "div",
              { "data-primary-only": String(props.primaryOnly) },
              slots.primary?.()
            ),
      })
    )
    app.component("HttpRequestOptions", RequestOptions)
    for (const name of [
      "HttpRequest",
      "HttpResponse",
      "EmbedsHeader",
      "EmbedsRequest",
      "HttpParameters",
      "HttpBody",
      "HttpHeaders",
      "HttpAuthorization",
      "HttpPreRequestScript",
      "HttpTests",
      "HttpRequestVariables",
    ]) {
      app.component(name, () => null)
    }
    if (container) app.use(diocPlugin, { container })
    app.use(i18n)
    app.mount(host)
  }

  async function mountOptions() {
    mountView(() =>
      h(RequestOptions, {
        modelValue: request.value,
        optionTab: "documentation",
        allowDocumentationEditing: true,
        properties: ["documentation"],
      })
    )
    // Wait for the same asynchronous component used when the tab opens.
    await vi.waitFor(() =>
      expect(host.querySelector(".editor-toolbar")).not.toBeNull()
    )
    await nextTick()
  }

  function modeButton(mode: "Visual" | "Markdown") {
    return Array.from(host.querySelectorAll("button")).find(
      (candidate) => candidate.textContent?.trim() === mode
    )!
  }

  async function switchMode(mode: "Visual" | "Markdown") {
    const button = modeButton(mode)
    button.click()
    await nextTick()
    expect(button.getAttribute("aria-pressed")).toBe("true")
  }

  const markdownField = () => host.querySelector("textarea")!

  function editMarkdown(value: string) {
    markdownField().value = value
    markdownField().dispatchEvent(new Event("input", { bubbles: true }))
  }

  function expectRenderedDocumentation(heading: string) {
    expect(host.querySelector(".tiptap h1")?.textContent).toBe(heading)
    expect(host.querySelector(".tiptap p")?.textContent).toBe(
      "გამარჯობა reader and GET."
    )
    expect(host.querySelector(".tiptap strong")?.textContent).toBe("reader")
    expect(host.querySelector(".tiptap p code")?.textContent).toBe("GET")

    const link = host.querySelector(".tiptap a")
    expect(link?.getAttribute("href")).toBe(
      "https://example.test/api?version=2#auth"
    )
    expect(link?.getAttribute("title")).toBe("Authentication guide")
    expect(link?.querySelector("strong")?.textContent).toBe("API reference")

    const surface = host.querySelector<HTMLElement & { editor: Editor }>(
      ".tiptap"
    )!
    expect(
      surface.editor.getJSON().content?.find((node) => node.type === "image")
        ?.attrs
    ).toMatchObject({
      src: "https://example.test/flow.png",
      alt: "Request flow diagram",
      title: "Request flow",
    })

    expect(host.querySelector(".tiptap > ul > li > p")?.textContent).toBe(
      "First item"
    )
    expect(
      host.querySelector(".tiptap > ul > li > ol > li > p")?.textContent
    ).toBe("Nested step")
    expect(
      host.querySelector(".tiptap > ul > li > ol > li > ul > li > p")
        ?.textContent
    ).toBe("Nested detail")
    expect(
      host.querySelector(".tiptap > ul > li:nth-child(2) > p")?.textContent
    ).toBe("Second item")
    const taskList = host.querySelector('.tiptap > ul[data-type="taskList"]')
    const parentTask = taskList?.querySelector(
      ':scope > li[data-checked="true"]'
    )
    const nestedTask = parentTask?.querySelector(
      'ul > li[data-checked="false"]'
    )
    expect(parentTask?.querySelector("p")?.textContent).toBe("Parent task")
    expect(nestedTask?.querySelector("p")?.textContent).toBe("Nested task")

    const alignments = ["left", "center", "right"]
    for (const [selector, values] of [
      ["th", ["Field", "Value", "Count"]],
      ["td", ["status", "ready", "42"]],
    ] as const) {
      const cells = Array.from(
        host.querySelectorAll<HTMLElement>(`.tiptap table ${selector}`)
      )
      expect(cells.map((cell) => cell.textContent)).toEqual(values)
      expect(cells.map((cell) => cell.style.textAlign)).toEqual(alignments)
    }
    expect(host.querySelector(".tiptap pre code")?.textContent).toBe(
      '{"ok":true}'
    )
    expect(host.querySelector(".tiptap pre code")?.classList).toContain(
      "language-json"
    )
  }

  async function reopenSavedRequest(index: number) {
    app?.unmount()
    const saved = getRESTCollection(0).requests[index]
    if (!isRESTRequest(saved)) throw new Error("Expected a saved REST request")
    request.value = cloneDeep(saved)
    await mountOptions()
  }

  beforeEach(async () => {
    i18n.global.locale.value = "en"
    request.value = { ...getDefaultRESTRequest(), description: documentation }
    setRESTCollections([
      makeCollection({
        name: "Documentation tests",
        folders: [],
        requests: [],
        auth: { authType: "inherit", authActive: true },
        headers: [],
        variables: [],
        description: null,
        preRequestScript: "",
        testScript: "",
      }),
    ])
    host = document.createElement("div")
    document.body.append(host)
    await mountOptions()
  })

  afterEach(() => {
    app?.unmount()
    app = undefined
    host.remove()
    setRESTCollections([])
    vi.mocked(getSingleRequest).mockReset()
    vi.unstubAllGlobals()
  })

  it("indents and outdents selected Markdown lines and lets Escape release Tab", async () => {
    await switchMode("Markdown")
    editMarkdown("first\nsecond\nthird")
    const field = markdownField()
    field.focus()
    field.setSelectionRange(1, 13)
    const key = (value: string, shiftKey = false) =>
      field.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: value,
          shiftKey,
          bubbles: true,
          cancelable: true,
        })
      )

    expect(key("Tab")).toBe(false)
    expect(field.value).toBe("    first\n    second\nthird")
    expect(key("Tab", true)).toBe(false)
    expect(field.value).toBe("first\nsecond\nthird")
    expect(request.value.description).toBe(field.value)
    expect(document.activeElement).toBe(field)
    key("Escape")
    expect(key("Tab")).toBe(true)
    expect(field.value).toBe("first\nsecond\nthird")
  })

  it("indents selected Visual paragraphs without replacing the text", async () => {
    request.value.description = "First paragraph\n\nSecond paragraph"
    await nextTick()
    const surface = host.querySelector<HTMLElement & { editor: Editor }>(
      ".tiptap"
    )!
    const editor = surface.editor
    editor.commands.setTextSelection({
      from: 1,
      to: editor.state.doc.content.size - 1,
    })
    const key = (shiftKey = false) =>
      surface.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Tab",
          shiftKey,
          bubbles: true,
          cancelable: true,
        })
      )

    expect(key()).toBe(false)
    expect(
      Array.from(surface.querySelectorAll("p"), (p) => p.textContent)
    ).toEqual(["\u2003First paragraph", "\u2003Second paragraph"])
    expect(request.value.description).toBe(
      "\u2003First paragraph\n\n\u2003Second paragraph"
    )
    expect(key(true)).toBe(false)
    expect(request.value.description).toBe(
      "First paragraph\n\nSecond paragraph"
    )
  })

  it("shows Visual image descriptions as text and preserves Markdown image source", async () => {
    const fetchImage = vi.fn()
    vi.stubGlobal("fetch", fetchImage)
    const image =
      '![Diagram](https://images.example.test/diagram.png?version=1 "Request diagram")'
    const source = `# API guide\n\n${image}`
    await switchMode("Markdown")
    editMarkdown(source)
    await switchMode("Visual")
    const surface = host.querySelector<HTMLElement & { editor: Editor }>(
      ".tiptap"
    )!
    expect(surface.textContent).toContain("Diagram")
    expect(surface.querySelector("img, picture, source, button")).toBeNull()
    expect(surface.editor.getHTML()).not.toContain("<img")

    expect(
      surface.editor.commands.insertContentAt(
        { from: 1, to: 1 + "API guide".length },
        "Edited heading"
      )
    ).toBe(true)
    await switchMode("Markdown")
    const saved = markdownField().value
    expect(saved).toContain(image)
    expect(saved).toContain("# Edited heading")

    await reopenSavedRequest(saveRESTRequestAs("0", request.value))
    expect(host.querySelector(".tiptap")?.textContent).toContain("Diagram")
    expect(host.querySelector(".tiptap img")).toBeNull()
    await switchMode("Markdown")
    expect(markdownField().value).toBe(saved)
    expect(fetchImage).not.toHaveBeenCalled()
  })

  it("shows preview image descriptions as inert text and preserves raw HTML on save", async () => {
    const fetchImage = vi.fn()
    vi.stubGlobal("fetch", fetchImage)
    const url = "https://images.example.test/audit.png"
    const source = [
      '<form><label>Form text<input name="demo"></label><button>Submit</button></form>',
      `<picture><source srcset="${url}"><img src="${url}" alt="HTML diagram" srcset="${url}"></picture>`,
      `<img src="${url}" alt="&lt;img src=literal-text&gt;">`,
      "![Markdown diagram](https://images.example.test/file?key=%3C%3Csecret_key%3E%3E)",
      `![](${url})`,
      "[Reference](https://example.test/docs?key=)\\<\\<secret_key>>",
      "| A | B |\n| :--- | ---: |\n| a | b |",
    ].join("\n\n")

    await switchMode("Markdown")
    editMarkdown(source)
    modeButton("Visual").click()
    await nextTick()
    expect(modeButton("Visual").disabled).toBe(true)
    await reopenSavedRequest(saveRESTRequestAs("0", request.value))
    expect(markdownField().value).toBe(source)

    app?.unmount()
    mountView(() =>
      h(MarkdownEditor, {
        readOnly: true,
        modelValue: request.value.description,
      })
    )
    expect(
      host.querySelector("form, label, input, source, picture, img, button")
    ).toBeNull()
    expect(host.textContent).toContain("Form text")
    expect(host.textContent).toContain("HTML diagram")
    expect(host.textContent).toContain("<img src=literal-text>")
    expect(host.textContent).toContain("Markdown diagram")
    expect(host.textContent).toContain("Image hidden")
    expect(host.textContent).toContain("<<secret_key>>")
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.test/docs?key="
    )
    expect(
      host.querySelector<HTMLElement>("th:last-child")?.style.textAlign
    ).toBe("right")
    expect(fetchImage).not.toHaveBeenCalled()
  })

  it("keeps the Documentation editor out of shared request options by default", async () => {
    app?.unmount()
    mountView(() =>
      h(RequestEmbed, {
        modelTab: {
          id: "shared",
          document: { type: "request", request: request.value, isDirty: false },
        },
        sharedRequestID: "shared",
        properties: ["documentation", "headers"],
      })
    )
    await nextTick()
    expect(host.querySelector('[data-option="headers"]')).not.toBeNull()
    expect(host.querySelector('[data-tab="documentation"]')).toBeNull()
    expect(host.querySelector(".editor-toolbar")).toBeNull()
    expect(request.value.description).toBe(documentation)
  })

  it("does not enable the editor for a read-only request or saved response snapshot", async () => {
    app?.unmount()
    const {
      name,
      endpoint,
      method,
      headers,
      params,
      body,
      auth,
      requestVariables,
    } = request.value
    const model = makeHoppRESTResponseOriginalRequest({
      name,
      endpoint,
      method,
      headers,
      params,
      body,
      auth,
      requestVariables,
    })
    mountView(() =>
      h(RequestOptions, {
        modelValue: model,
        optionTab: "documentation",
        allowDocumentationEditing: true,
      })
    )
    await nextTick()
    expect(host.querySelector('[data-option="params"]')).not.toBeNull()
    expect(host.querySelector('[data-tab="documentation"]')).toBeNull()

    app?.unmount()
    mountView(() =>
      h(RequestOptions, {
        modelValue: shallowReadonly(request.value),
        optionTab: "documentation",
        allowDocumentationEditing: true,
      })
    )
    await nextTick()
    expect(host.querySelector('[data-tab="documentation"]')).toBeNull()
  })

  function mountTeamRequest(teamID?: string) {
    app?.unmount()
    const adapter = new TeamListAdapter(true, false)
    const container = new TestContainer()
    container.bindMock(WorkspaceService, {
      acquireTeamListAdapter: () => adapter,
    })
    const tab = ref<HoppTab<HoppRequestDocument>>({
      id: "request-tab",
      document: {
        type: "request",
        request: request.value,
        isDirty: false,
        optionTabPreference: "documentation",
        saveContext: {
          originLocation: "team-collection",
          requestID: "request-id",
          teamID,
        },
      },
    })
    mountView(() => h(RequestTab, { modelValue: tab.value }), container)
    return adapter.teamList$
  }

  const team = (
    id: string,
    myRole: TeamAccessRole
  ): GetMyTeamsQuery["myTeams"][number] => ({
    id,
    name: id,
    myRole,
    ownersCount: 1,
    teamMembers: [],
  })

  it("requires a write role on the request's own team and closes the editor if it is revoked", async () => {
    const teams = mountTeamRequest("owning-team")
    teams.next([
      team("another-team", TeamAccessRole.Owner),
      team("owning-team", TeamAccessRole.Viewer),
    ])
    await nextTick()
    expect(host.querySelector('[data-primary-only="false"]')).not.toBeNull()
    expect(host.querySelector('[data-option="params"]')).not.toBeNull()
    expect(host.querySelector('[data-tab="documentation"]')).toBeNull()

    teams.next([team("owning-team", TeamAccessRole.Editor)])
    await vi.waitFor(() => expect(host.querySelector(".tiptap")).not.toBeNull())
    expect(host.querySelector('[data-primary-only="true"]')).not.toBeNull()

    teams.next([team("owning-team", TeamAccessRole.Viewer)])
    await nextTick()
    expect(host.querySelector('[data-primary-only="false"]')).not.toBeNull()
    expect(host.querySelector(".tiptap")).toBeNull()
    expect(request.value.description).toBe(documentation)
  })

  it("waits for the owning team of a legacy tab and keeps editing off when lookup fails", async () => {
    vi.mocked(getSingleRequest).mockResolvedValue(
      left({ type: "gql_error", error: "team_req/not_found" })
    )
    const teams = mountTeamRequest()
    teams.next([team("owning-team", TeamAccessRole.Owner)])
    await vi.waitFor(() =>
      expect(getSingleRequest).toHaveBeenCalledWith("request-id")
    )
    expect(host.querySelector('[data-tab="documentation"]')).toBeNull()

    vi.mocked(getSingleRequest).mockResolvedValue(
      right({
        request: {
          id: "request-id",
          collectionID: "collection-id",
          title: "Request",
          request: "{}",
          teamID: "owning-team",
        },
      })
    )
    teams.next([team("owning-team", TeamAccessRole.Owner)])
    await vi.waitFor(() => expect(host.querySelector(".tiptap")).not.toBeNull())
  })

  it("updates translated controls and editor labels when the locale changes", async () => {
    expect(host.querySelector(".tiptap")?.getAttribute("aria-label")).toBe(
      "Documentation visual editor"
    )

    i18n.global.locale.value = "fr"
    await nextTick()
    expect(host.querySelector('button[aria-label="Gras"]')?.textContent).toBe(
      "G"
    )
    expect(host.querySelector(".tiptap")?.getAttribute("aria-label")).toBe(
      "Éditeur visuel de documentation"
    )
    await switchMode("Markdown")
    expect(markdownField().placeholder).toBe("Ajouter une description")
    expect(markdownField().getAttribute("aria-label")).toBe(
      "Documentation Markdown"
    )
    expect(markdownField().value).toBe(documentation)
  })

  it("preserves the exact Markdown when switching modes without edits", async () => {
    expectRenderedDocumentation("API guide")
    await switchMode("Markdown")
    expect(markdownField().value).toBe(documentation)
    await switchMode("Visual")
    expectRenderedDocumentation("API guide")
    await switchMode("Markdown")
    expect(markdownField().value).toBe(documentation)
    expect(request.value.description).toBe(documentation)
  })

  it("saves Markdown edits and reopens them with their original source and formatting", async () => {
    await switchMode("Markdown")
    const edited = documentation.replace("API guide", "Updated API guide")
    editMarkdown(edited)
    await switchMode("Visual")
    expectRenderedDocumentation("Updated API guide")
    await switchMode("Markdown")
    expect(markdownField().value).toBe(edited)

    const index = saveRESTRequestAs("0", request.value)
    await reopenSavedRequest(index)
    expectRenderedDocumentation("Updated API guide")
    await switchMode("Markdown")
    expect(markdownField().value).toBe(edited)
  })

  it("saves Visual edits as Markdown and preserves formatting on reopen", async () => {
    const index = saveRESTRequestAs("0", cloneDeep(request.value))
    const surface = host.querySelector<HTMLElement & { editor: Editor }>(
      ".tiptap"
    )!
    // Drive the same editor transaction used for text input in the heading.
    expect(
      surface.editor.commands.insertContentAt(
        { from: 1, to: 1 + "API guide".length },
        "Visual edit"
      )
    ).toBe(true)
    await switchMode("Markdown")
    const edited = markdownField().value
    expect(edited).toMatch(/^# Visual edit\n/)
    expect(edited).toMatch(/\|\s*:-+\s*\|\s*:-+:\s*\|\s*-+:\s*\|/)
    expect(edited).toBe(request.value.description)
    await switchMode("Visual")
    expectRenderedDocumentation("Visual edit")

    editRESTRequest("0", index, request.value)
    await reopenSavedRequest(index)
    expectRenderedDocumentation("Visual edit")
    await switchMode("Markdown")
    expect(markdownField().value).toBe(edited)
  })

  it.each([
    ["inline HTML", 'Use <span data-note="keep">this</span> setting.'],
    ["block HTML", "<details>\n<summary>Settings</summary>\n</details>"],
    ["HTML comments", "# API guide\n\n<!-- Author notes -->"],
    [
      "reference links",
      "[API guide][guide]\n\n[guide]: https://example.test/api",
    ],
    ["footnotes", "See the note.[^note]\n\n[^note]: Author's note."],
    [
      "linked images",
      "[![Diagram](https://example.test/flow.png)](https://example.test/api)",
    ],
  ])(
    "keeps %s in Markdown after a Visual attempt and save",
    async (_, source) => {
      await switchMode("Markdown")
      editMarkdown(source)
      modeButton("Visual").click()
      await nextTick()

      expect(modeButton("Visual").disabled).toBe(true)
      expect(modeButton("Markdown").getAttribute("aria-pressed")).toBe("true")
      expect(host.querySelector('[role="status"]')?.textContent).toContain(
        "Visual mode cannot preserve"
      )
      expect(markdownField().value).toBe(source)
      expect(request.value.description).toBe(source)

      const index = saveRESTRequestAs("0", request.value)
      await reopenSavedRequest(index)
      expect(modeButton("Markdown").getAttribute("aria-pressed")).toBe("true")
      expect(modeButton("Visual").disabled).toBe(true)
      expect(markdownField().value).toBe(source)
    }
  )

  it("returns to Visual when raw HTML is replaced with code examples", async () => {
    request.value = {
      ...getDefaultRESTRequest(),
      description: "<div>Example</div>",
    }
    await nextTick()
    expect(modeButton("Visual").disabled).toBe(true)

    const safe = "Use `<div>`.\n\n```html\n<div>Example</div>\n```"
    editMarkdown(safe)
    await nextTick()
    await switchMode("Visual")
    expect(host.querySelector(".tiptap p code")?.textContent).toBe("<div>")
    expect(host.querySelector(".tiptap pre code")?.textContent).toBe(
      "<div>Example</div>"
    )
    await switchMode("Markdown")
    expect(markdownField().value).toBe(safe)
  })

  it("opens an empty saved description in Visual mode", async () => {
    const index = saveRESTRequestAs("0", getDefaultRESTRequest())
    await reopenSavedRequest(index)
    expect(modeButton("Visual").getAttribute("aria-pressed")).toBe("true")
    expect(host.querySelector(".tiptap")?.textContent).toBe("")
  })
})
