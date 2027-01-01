import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { onModalClosed, onModalOpened, trapTabInsideModal } from "../modalFocus"

const setupDom = () => {
  document.body.innerHTML = `
    <div id="app">
      <button id="page-button">page</button>
    </div>
    <div id="hoppscotch-modal-portal">
      <div role="dialog">
        <div class="fixed inset-0 transition-opacity">
          <div id="backdrop" tabindex="0"></div>
        </div>
        <div>
          <input id="first" />
          <button id="middle">middle</button>
          <button id="last">last</button>
        </div>
      </div>
    </div>
  `
}

const pressTab = (shiftKey = false) => {
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey,
    bubbles: true,
    cancelable: true,
  })
  trapTabInsideModal(event)
  return event
}

describe("modalFocus", () => {
  let openCount = 0

  const openModal = () => {
    onModalOpened()
    openCount++
  }

  beforeEach(() => {
    setupDom()
  })

  afterEach(() => {
    while (openCount > 0) {
      onModalClosed()
      openCount--
    }
    document.body.innerHTML = ""
  })

  it("makes the app root inert while a modal is open and restores it on close", () => {
    const appRoot = document.getElementById("app")!

    expect(appRoot.hasAttribute("inert")).toBe(false)

    openModal()
    expect(appRoot.hasAttribute("inert")).toBe(true)

    openModal()
    onModalClosed()
    openCount--
    expect(appRoot.hasAttribute("inert")).toBe(true)

    onModalClosed()
    openCount--
    expect(appRoot.hasAttribute("inert")).toBe(false)
  })

  it("wraps Tab from the last dialog control back to the first", () => {
    openModal()
    const first = document.getElementById("first")!
    const last = document.getElementById("last")!

    last.focus()
    const event = pressTab()

    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
  })

  it("wraps Shift+Tab from the first dialog control back to the last", () => {
    openModal()
    const first = document.getElementById("first")!
    const last = document.getElementById("last")!

    first.focus()
    const event = pressTab(true)

    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(last)
  })

  it("does not move focus for Tab between inner dialog controls", () => {
    openModal()
    const middle = document.getElementById("middle")!

    middle.focus()
    const event = pressTab()

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(middle)
  })

  it("pulls focus into the dialog when it is outside (e.g. on the page behind)", () => {
    openModal()
    const pageButton = document.getElementById("page-button")!
    const first = document.getElementById("first")!

    pageButton.focus()
    const event = pressTab()

    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
  })

  it("never focuses the backdrop", () => {
    openModal()
    const backdrop = document.getElementById("backdrop")!
    const last = document.getElementById("last")!

    last.focus()
    pressTab()

    expect(document.activeElement).not.toBe(backdrop)
  })

  it("does nothing when no modal is open", () => {
    const pageButton = document.getElementById("page-button")!

    pageButton.focus()
    const event = pressTab()

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(pageButton)
  })
})
