import { onBeforeUnmount, onMounted } from "vue"
import {
  HoppActionWithOptionalArgs,
  invokeAction,
  isActionBound,
} from "./actions"
import {
  getKeyboardLayoutStrategy,
  type KeyboardLayoutStrategy,
} from "./keyboard-strategy"
import { isAppleDevice } from "./platformutils"
import {
  isCodeMirrorEditor,
  isDOMElement,
  isInShortcutsFlyout,
  isMonacoEditor,
  isTypableElement,
} from "./utils/dom"
import { getKernelMode } from "@hoppscotch/kernel"
import { listen } from "@tauri-apps/api/event"

/**
 * This variable keeps track whether keybindings are being accepted
 * true -> Keybindings are checked
 * false -> Key presses are ignored (Keybindings are not checked)
 */
let keybindingsEnabled = true

/**
 * Set while a workspace overlay covers the app, so shortcuts can't act on the
 * workspace behind it. Kept apart from `keybindingsEnabled`, which modals
 * toggle on open and close.
 */
let keybindingsSuspended = false

export const setKeybindingsSuspended = (suspended: boolean) => {
  keybindingsSuspended = suspended
}

/**
 * Unlisten function for Tauri event
 */
let unlistenTauriEvent: (() => void) | null = null

/**
 * Keydown events the listener has acted on. Handlers on the focused element
 * get the same event after it (see `isHandledByKeybinding`)
 */
const handledKeyEvents = new WeakSet<KeyboardEvent>()

/**
 * Alt is also regarded as macOS OPTION (⌥) key
 * Ctrl is also regarded as macOS COMMAND (⌘) key (NOTE: this differs from HTML Keyboard spec where COMMAND is Meta key!)
 */
type ModifierKeys =
  | "ctrl"
  | "alt"
  | "shift"
  | "ctrl-shift"
  | "alt-shift"
  | "ctrl-alt"
  | "ctrl-alt-shift"

/* eslint-disable prettier/prettier */
// prettier-ignore
type Key =
  | "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h" | "i" | "j"
  | "k" | "l" | "m" | "n" | "o" | "p" | "q" | "r" | "s" | "t"
  | "u" | "v" | "w" | "x" | "y" | "z" | "0" | "1" | "2" | "3"
  | "4" | "5" | "6" | "7" | "8" | "9" | "up" | "down" | "left"
  | "right" | "/" | "?" | "." | "enter" | "tab" | "delete" | "backspace"
  | "[" | "]"
/* eslint-enable */

type ModifierBasedShortcutKey = `${ModifierKeys}-${Key}`
// Singular keybindings (these will be disabled when an input-ish area has been focused)
type SingleCharacterShortcutKey = `${Key}`

type ShortcutKey = ModifierBasedShortcutKey | SingleCharacterShortcutKey

// Base bindings available on all platforms
const baseBindings: {
  [_ in ShortcutKey]?: HoppActionWithOptionalArgs
} = {
  "ctrl-enter": "request.send-cancel",
  "ctrl-i": "request.reset",
  "ctrl-u": "request.share-request",
  "ctrl-s": "request-response.save",
  "ctrl-shift-s": "request.save-as",
  "alt-up": "request.method.next",
  "alt-down": "request.method.prev",
  "alt-g": "request.method.get",
  "alt-h": "request.method.head",
  "alt-p": "request.method.post",
  "alt-u": "request.method.put",
  "alt-x": "request.method.delete",
  "ctrl-k": "modals.search.toggle",
  "ctrl-/": "editor.comment-toggle",
  "shift-/": "modals.support.toggle",
  "ctrl-shift-/": "flyouts.keybinds.toggle",
  "ctrl-m": "modals.share.toggle",
  "alt-t": "tab.switch-protocol",
  "alt-r": "navigation.jump.rest",
  "alt-q": "navigation.jump.graphql",
  "alt-w": "navigation.jump.realtime",
  "alt-d": "navigation.jump.documentation",
  "alt-s": "navigation.jump.settings",
  "alt-m": "navigation.jump.profile",
  "ctrl-shift-p": "response.preview.toggle",
  "ctrl-j": "response.file.download",
  "ctrl-.": "response.copy",
  "ctrl-e": "response.save-as-example",
  "ctrl-shift-l": "editor.format",
  "ctrl-z": "editor.undo",
  "ctrl-y": "editor.redo",
}

// Web-only bindings
const webBindings: {
  [_ in ShortcutKey]?: HoppActionWithOptionalArgs
} = {
  "ctrl-d": "tab.close-current",
}

// Desktop-only bindings
const desktopBindings: {
  [_ in ShortcutKey]?: HoppActionWithOptionalArgs
} = {
  "ctrl-w": "tab.close-current",
  "ctrl-t": "tab.open-new",
  "ctrl-shift-t": "tab.reopen-closed",
  "ctrl-alt-left": "tab.prev",
  "ctrl-alt-right": "tab.next",
  "ctrl-alt-0": "tab.switch-to-last",
  "ctrl-alt-9": "tab.switch-to-first",
  "ctrl-q": "app.quit",
  "ctrl-alt-u": "request.focus-url",
  "ctrl-alt-]": "tab.mru-switch",
  "ctrl-alt-[": "tab.mru-switch-reverse",
}

/**
 * Get bindings based on the current kernel mode
 */
function getActiveBindings(): typeof baseBindings {
  const kernelMode = getKernelMode()

  if (kernelMode === "desktop") {
    return {
      ...baseBindings,
      ...desktopBindings,
    }
  }

  return {
    ...baseBindings,
    ...webBindings,
  }
}

export const bindings = getActiveBindings()

// Actions whose key passes through while no mounted view handles them
const handlerGatedActions = new Set<HoppActionWithOptionalArgs>([
  "tab.switch-protocol",
])

/**
 * A composable that hooks to the caller component's
 * lifecycle and hooks to the keyboard events to fire
 * the appropriate actions based on keybindings
 */
export function hookKeybindingsListener() {
  onMounted(async () => {
    // Use capture phase to intercept events before browser handles them
    document.addEventListener("keydown", handleKeyDown, true)

    // Listen for Tauri events (desktop only)
    if (getKernelMode() === "desktop") {
      try {
        unlistenTauriEvent = await listen(
          "hoppscotch_desktop_shortcut",
          (ev) => {
            console.info("Tauri shortcut ev", ev)
            handleTauriShortcut(ev.payload as string)
          }
        )
      } catch (error) {
        console.error("Failed to setup Tauri event listener:", error)
      }
    }
  })

  onBeforeUnmount(() => {
    document.removeEventListener("keydown", handleKeyDown, true)

    if (unlistenTauriEvent) {
      unlistenTauriEvent()
      unlistenTauriEvent = null
    }
  })
}

function handleKeyDown(ev: KeyboardEvent) {
  // Do not check keybinds if the mode is disabled
  if (!keybindingsEnabled || keybindingsSuspended) return

  // Skip during IME composition (CJK input). Modern browsers report
  // `isComposing`. Older ones use the sentinel `keyCode === 229`.
  // Either way the keystroke belongs to a composition, not a shortcut.
  if (ev.isComposing || ev.keyCode === 229) return

  // Skip when AltGr is the modifier. Browsers report AltGr as Ctrl+Alt
  // on Windows, so QWERTZ users typing `[` via AltGr+8 would otherwise
  // match Ctrl+Alt+[ (the MRU tab shortcut) and steal the keystroke.
  // `getModifierState("AltGraph")` is true only for AltGr, not for
  // genuine Ctrl+Alt presses.
  if (ev.getModifierState("AltGraph")) return

  const binding = generateKeybindingString(ev)
  if (!binding) return

  const activeBindings = getActiveBindings()
  const boundAction = activeBindings[binding]

  // Special handling for Ctrl+D (tab close for web browsers)
  if (binding === "ctrl-d" && boundAction) {
    ev.preventDefault()
    ev.stopPropagation()
    ev.stopImmediatePropagation()

    if (boundAction) {
      handledKeyEvents.add(ev)
      invokeAction(boundAction, undefined, "keypress")
    }
    return
  }

  // Special handling for undo/redo - let CodeMirror and Monaco handle these in editors
  if (binding === "ctrl-z" || binding === "ctrl-y") {
    const target = ev.target
    if (
      isDOMElement(target) &&
      (isCodeMirrorEditor(target) ||
        isMonacoEditor(target) ||
        isTypableElement(target))
    ) {
      return
    }
  }

  // Special handling for comment toggle - let CodeMirror and Monaco handle this in editors
  if (binding === "ctrl-/") {
    const target = ev.target

    if (!isDOMElement(target)) return

    // Let editors handle it normally
    if (isCodeMirrorEditor(target) || isMonacoEditor(target)) return

    // If inside shortcuts flyout, always toggle it (even if focused on search input)
    // If not in editor or input, fall back to keybinds flyout
    const shouldToggle =
      isInShortcutsFlyout(target) || !isTypableElement(target)

    if (shouldToggle) {
      handledKeyEvents.add(ev)
      invokeAction("flyouts.keybinds.toggle", undefined, "keypress")
      ev.preventDefault()
      return
    }

    // If in a normal input field, let browser handle it
    return
  }

  // Special handling for shift-/ (support menu) - don't trigger in editors or inputs
  if (binding === "shift-/") {
    const target = ev.target

    if (!isDOMElement(target)) return

    // Let editors and inputs handle it normally (user is just typing "/")
    if (
      isCodeMirrorEditor(target) ||
      isMonacoEditor(target) ||
      isTypableElement(target)
    ) {
      return
    }
  }

  // If no action is bound, do nothing
  if (!boundAction) return

  if (handlerGatedActions.has(boundAction) && !isActionBound(boundAction).value)
    return

  ev.preventDefault()
  handledKeyEvents.add(ev)
  invokeAction(boundAction, undefined, "keypress")
}

/**
 * Whether the keybinding listener has already acted on this keydown. It
 * listens in the capture phase, so a handler on the focused element gets the
 * event after it and can leave such a press to the shortcut.
 */
export function isHandledByKeybinding(ev: KeyboardEvent): boolean {
  return handledKeyEvents.has(ev)
}

function handleTauriShortcut(shortcut: string) {
  console.info("Tauri shortcut:", shortcut)

  // Do not check keybinds if the mode is disabled
  if (!keybindingsEnabled || keybindingsSuspended) return

  const activeBindings = getActiveBindings()
  const boundAction = activeBindings[shortcut as ShortcutKey]
  if (!boundAction) return

  invokeAction(boundAction, undefined, "keypress")
}

function generateKeybindingString(ev: KeyboardEvent): ShortcutKey | null {
  const target = ev.target

  // We may or may not have a modifier key
  const modifierKey = getActiveModifier(ev)

  // We will always have a non-modifier key
  const key = getPressedKey(ev)
  if (!key) return null

  // All key combos backed by modifiers are valid shortcuts (whether currently typing or not)
  if (modifierKey) {
    // If the modifier is shift and the target is an input or codemirror editor, we ignore
    if (
      modifierKey === "shift" &&
      isDOMElement(target) &&
      (isTypableElement(target) || isCodeMirrorEditor(target))
    ) {
      return null
    }

    // Restrict alt+up and alt+down when the target is a CodeMirror or Monaco editor
    if (
      modifierKey === "alt" &&
      (key === "up" || key === "down") &&
      (isCodeMirrorEditor(target) || isMonacoEditor(target))
    ) {
      return null
    }

    return `${modifierKey}-${key}`
  }

  // no modifier key here then we do not do anything while on input
  if (isDOMElement(target) && isTypableElement(target)) return null

  // single key while not input
  return `${key}`
}

function getPressedKey(ev: KeyboardEvent): Key | null {
  return resolvePressedKey(ev, getKeyboardLayoutStrategy())
}

// Minimal subset of `KeyboardEvent` so unit tests can construct fixtures
// without a JSDOM event. `getModifierState` is optional because the only
// call site (numpad detection) tolerates its absence.
export type KeyboardEventLike = Pick<KeyboardEvent, "key" | "code"> & {
  getModifierState?: KeyboardEvent["getModifierState"]
}

/**
 * Resolves a keyboard event into the registered shortcut key, dispatching
 * letter and digit lookups through the active layout strategy.
 *
 * Strategies only affect the letter and digit branches because those are
 * the keys whose `event.key` and `event.code` diverge across layouts.
 * Arrow keys, Tab, Enter, brackets, and the "?" → "/" mapping are layout
 * stable, so the same checks apply regardless of strategy.
 *
 * `"key"` uses `event.key` (the typed character), which suits AZERTY,
 * QWERTZ, and Dvorak users whose keycap labels match the shortcut they
 * want to fire. `"code"` uses `event.code` (the physical key position),
 * which suits Cyrillic and CJK users with US-QWERTY muscle memory.
 * `"hybrid"` prefers `event.key` when it produces a Latin glyph and
 * falls back to `event.code` otherwise, covering both populations.
 *
 * Both `getPressedKey` (the in-page handler entry) and the capture-phase
 * listener in `selfhost-web/main.ts` call this with the active strategy
 * from `getKeyboardLayoutStrategy`.
 */
export function resolvePressedKey(
  ev: KeyboardEventLike,
  strategy: KeyboardLayoutStrategy
): Key | null {
  const key = (ev.key ?? "").toLowerCase()
  const code = ev.code ?? ""

  // Letters
  const letterFromKey =
    key.length === 1 && key >= "a" && key <= "z" ? (key as Key) : null
  const letterFromCode =
    code.startsWith("Key") && code.length === 4
      ? (code[3].toLowerCase() as Key)
      : null
  // The "code" branch falls back to event.key when event.code is empty
  // (synthetic events, certain older environments) so a Latin-letter
  // shortcut still resolves rather than silently dropping. Matches the
  // pre-strategy resolver's contract.
  const letter =
    strategy === "key"
      ? letterFromKey
      : strategy === "code"
        ? (letterFromCode ?? (!code ? letterFromKey : null))
        : (letterFromKey ?? letterFromCode)
  if (letter) return letter

  // Arrow keys (ArrowUp → up, etc)
  if (key.startsWith("arrow")) {
    return key.slice(5) as Key
  }

  if (key === "tab") return "tab"
  if (key === "delete") return "delete"
  if (key === "backspace") return "backspace"

  // Shift+/ produces "?" on most layouts but the shortcut is registered as "/"
  if (key === "?") return "/"

  // Punctuation checked before digit codes because some layouts produce
  // these characters from physical digit keys (e.g. AZERTY produces [
  // via AltGr+5 which has code "Digit5").
  if (key === "/" || key === "." || key === "enter") return key
  if (key === "[" || key === "]") return key

  // Bracket fallback for non-Latin layouts where the physical bracket
  // keys don't type [/] (e.g. Russian Cyrillic where KeyBracketLeft
  // types "х"). The shortcut is registered as ctrl-alt-[ so users
  // pressing the keycap labelled [ still fire it regardless of layout.
  if (code === "BracketLeft") return "["
  if (code === "BracketRight") return "]"

  // Digits
  const digitFromKey =
    key.length === 1 && key >= "0" && key <= "9" ? (key as Key) : null
  const digitFromCode =
    code.startsWith("Digit") && code.length === 6 ? (code[5] as Key) : null
  const digit =
    strategy === "key"
      ? digitFromKey
      : strategy === "code"
        ? digitFromCode
        : (digitFromKey ?? digitFromCode)
  if (digit) return digit

  // Numpad digits (Numpad0–Numpad9), only when NumLock is on.
  // When NumLock is off the physical keys act as navigation (Home, End, etc)
  // but event.code still returns Numpad0-Numpad9.
  if (
    code.startsWith("Numpad") &&
    code.length === 7 &&
    ev.getModifierState?.("NumLock")
  ) {
    return code.slice(6) as Key
  }

  return null
}

function getActiveModifier(ev: KeyboardEvent): ModifierKeys | null {
  const modifierKeys = {
    ctrl: isAppleDevice() ? ev.metaKey : ev.ctrlKey,
    alt: ev.altKey,
    shift: ev.shiftKey,
  }

  // active modifier: ctrl | alt | ctrl-alt | ctrl-shift | ctrl-alt-shift | alt-shift
  // modiferKeys object's keys are sorted to match the above order
  const activeModifier = Object.keys(modifierKeys)
    .filter((key) => modifierKeys[key as keyof typeof modifierKeys])
    .join("-")

  return activeModifier === "" ? null : (activeModifier as ModifierKeys)
}

/**
 * This composable allows for the UI component to be disabled if the component in question is mounted
 */
export function useKeybindingDisabler() {
  // TODO: Move to a lock based system that keeps the bindings disabled until all locks are lifted
  const disableKeybindings = () => {
    keybindingsEnabled = false
  }

  const enableKeybindings = () => {
    keybindingsEnabled = true
  }

  return {
    disableKeybindings,
    enableKeybindings,
  }
}
