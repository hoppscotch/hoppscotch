import { EditorState } from "@codemirror/state"
import { EditorView, HoverTooltipSource } from "@codemirror/view"
import { describe, expect, it, onTestFinished, vi } from "vitest"

const hover = vi.hoisted(() => ({ source: null as HoverTooltipSource | null }))

vi.mock("@codemirror/view", async (importOriginal) => {
  const view = await importOriginal<typeof import("@codemirror/view")>()

  return {
    ...view,
    hoverTooltip: (source: HoverTooltipSource) => {
      hover.source = source
      return view.hoverTooltip(source)
    },
  }
})

vi.mock("~icons/lucide/square-asterisk?raw", () => ({ default: "<svg />" }))

import { HoppPredefinedVariablesPlugin } from "../HoppPredefinedVariables"

const hoverOver = (doc: string, word: string) => {
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [new HoppPredefinedVariablesPlugin().extension],
    }),
  })
  onTestFinished(() => view.destroy())

  return () => hover.source!(view, doc.indexOf(word) + 1, 1)
}

describe("predefined variable tooltip", () => {
  it("shows up on every hover, not on every other one", () => {
    const hoverGuid = hoverOver("https://example.com/<<$guid>>", "guid")

    for (let i = 0; i < 6; i++) {
      expect(hoverGuid()).not.toBeNull()
    }
  })

  it("does not show up on text outside a predefined variable", () => {
    const hoverHost = hoverOver("https://example.com/<<$guid>>", "example")

    expect(hoverHost()).toBeNull()
  })
})
