import { describe, expect, test, vi } from "vitest"

vi.mock("@hoppscotch/kernel", () => ({ getKernelMode: () => "desktop" }))

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }))

import { listen } from "@tauri-apps/api/event"
import { createApp } from "vue"
import { bindAction, unbindAction } from "../actions"
import {
  bindings,
  hookKeybindingsListener,
  useKeybindingDisabler,
} from "../keybindings"
import { getShortcuts } from "../shortcuts"
import { getPlatformShiftKey, getPlatformSpecialKey } from "../platformutils"

describe("desktop bindings", () => {
  // The desktop shell sends ctrl-shift-t for Ctrl/Cmd+Shift+T, so the chord
  // needs an action here or the keypress does nothing.
  test("ctrl-shift-t reopens the last closed tab", () => {
    expect(bindings["ctrl-shift-t"]).toBe("tab.reopen-closed")
  })

  test("desktop shortcuts wait for the last keybinding lock", async () => {
    vi.mocked(listen).mockResolvedValueOnce(() => {})
    const handler = vi.fn()
    const first = useKeybindingDisabler()
    const second = useKeybindingDisabler()
    const app = createApp({
      setup() {
        hookKeybindingsListener()
        return () => null
      },
    })
    app.mount(document.createElement("div"))
    bindAction("tab.reopen-closed", handler)
    try {
      await Promise.resolve()
      const [event, dispatch] = vi.mocked(listen).mock.calls[0]
      expect(event).toBe("hoppscotch_desktop_shortcut")
      const shortcut = { event, id: 1, payload: "ctrl-shift-t" }
      first.disableKeybindings()
      second.disableKeybindings()
      first.enableKeybindings()
      dispatch(shortcut)
      expect(handler).not.toHaveBeenCalled()
      second.enableKeybindings()
      dispatch(shortcut)
      expect(handler).toHaveBeenCalledOnce()
    } finally {
      first.enableKeybindings()
      second.enableKeybindings()
      unbindAction("tab.reopen-closed", handler)
      app.unmount()
    }
  })

  test("the shortcuts list shows the reopen chord", () => {
    const reopen = getShortcuts((x) => x).find(
      (s) => s.label === "shortcut.tabs.reopen_tab"
    )
    expect(reopen?.keys).toEqual([
      getPlatformSpecialKey(),
      getPlatformShiftKey(),
      "T",
    ])
  })
})
