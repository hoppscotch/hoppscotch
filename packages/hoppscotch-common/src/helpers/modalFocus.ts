const APP_ROOT_ID = "app"
const MODAL_PORTAL_ID = "hoppscotch-modal-portal"

// Elements the modal library renders as its backdrop are focusable but are not
// part of the dialog panel, so they are excluded from the focus cycle.
const BACKDROP_CLASS = "transition-opacity"

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(",")

let openModalCount = 0

const syncAppRootInert = () => {
  const appRoot = document.getElementById(APP_ROOT_ID)
  if (!appRoot) return

  if (openModalCount > 0) {
    appRoot.setAttribute("inert", "")
  } else {
    appRoot.removeAttribute("inert")
  }
}

/**
 * Called when a modal is mounted. While at least one modal is open, the main
 * app is made inert so focus, pointer and assistive tech cannot reach the page
 * behind the dialog.
 */
export const onModalOpened = () => {
  openModalCount++
  syncAppRootInert()
}

/**
 * Called when a modal is unmounted.
 */
export const onModalClosed = () => {
  openModalCount = Math.max(0, openModalCount - 1)
  syncAppRootInert()
}

/**
 * Keeps Tab / Shift+Tab focus cycling inside the topmost open modal dialog.
 */
export const trapTabInsideModal = (e: KeyboardEvent) => {
  if (e.key !== "Tab" || openModalCount === 0) return

  const portal = document.getElementById(MODAL_PORTAL_ID)
  const dialogs = portal?.querySelectorAll<HTMLElement>("[role='dialog']")
  const dialog = dialogs?.[dialogs.length - 1]
  if (!dialog) return

  const focusables = Array.from(
    dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((el) => !el.closest(`.${BACKDROP_CLASS}`))

  if (focusables.length === 0) return

  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const active = document.activeElement
  const focusIsInside = active !== null && dialog.contains(active)

  if (e.shiftKey) {
    if (!focusIsInside || active === first) {
      e.preventDefault()
      last.focus()
    }
  } else if (!focusIsInside || active === last) {
    e.preventDefault()
    first.focus()
  }
}

let trapInstalled = false

/**
 * Registers the document-level Tab handler once for the app lifetime.
 */
export const installModalFocusTrap = () => {
  if (trapInstalled) return
  trapInstalled = true
  document.addEventListener("keydown", trapTabInsideModal, true)
}
