<template>
  <section
    class="documentation-editor"
    @click.stop
    @keydown.capture="handleEditorFocusKey"
  >
    <span :id="keyboardHintId" class="sr-only">
      {{ t("documentation.editor.keyboard_hint") }}
    </span>
    <div class="editor-toolbar" :aria-label="t('documentation.editor.toolbar')">
      <button
        type="button"
        :aria-pressed="mode === 'visual'"
        :disabled="visualUnavailable"
        @click="setMode('visual')"
      >
        {{ t("documentation.editor.visual") }}
      </button>
      <button
        type="button"
        :aria-pressed="mode === 'markdown'"
        @click="setMode('markdown')"
      >
        {{ t("documentation.editor.markdown") }}
      </button>
      <template v-if="mode === 'visual' && editor">
        <span class="border-l border-divider h-5 mx-1" />
        <button
          v-for="action in actions"
          :key="action.label"
          type="button"
          :title="action.label"
          :aria-label="action.label"
          @mousedown.prevent
          @click="action.run()"
        >
          {{ action.text }}
        </button>
      </template>
    </div>
    <p
      v-if="visualUnavailable"
      class="px-4 py-2 text-secondaryLight"
      role="status"
    >
      {{ t("documentation.editor.visual_unavailable") }}
    </p>
    <EditorContent
      v-show="mode === 'visual'"
      :editor="editor"
      class="min-h-0 flex-1 overflow-auto"
    />
    <textarea
      v-if="mode === 'markdown'"
      :value="source"
      class="markdown-source"
      :aria-label="t('documentation.editor.markdown_field')"
      :aria-describedby="keyboardHintId"
      :placeholder="placeholder ?? t('documentation.add_request_description')"
      spellcheck="false"
      @keydown.tab="indentMarkdown"
      @input="updateSource(($event.target as HTMLTextAreaElement).value)"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch, watchEffect } from "vue"
import { useI18n } from "@composables/i18n"
import {
  EditorContent,
  useEditor,
  VueNodeViewRenderer,
  type Editor,
} from "@tiptap/vue-3"
import StarterKit from "@tiptap/starter-kit"
import { Markdown } from "@tiptap/markdown"
import { TableKit } from "@tiptap/extension-table"
import Image from "@tiptap/extension-image"
import TaskList from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import RichEditorImage from "./RichEditorImage.vue"

const props = withDefaults(
  defineProps<{ modelValue?: string; placeholder?: string }>(),
  {
    modelValue: "",
    placeholder: undefined,
  }
)
const t = useI18n()
const emit = defineEmits<{
  (event: "update:modelValue", value: string): void
}>()
const mode = ref<"visual" | "markdown">("visual")
const source = ref(props.modelValue)
const visualUnavailable = ref(false)

function updateSource(value: string) {
  visualUnavailable.value = false
  source.value = value
  emit("update:modelValue", value)
}

const keyboardHintId = useId()
const markdownIndent = "    "
const visualIndent = "\u2003"
let allowFocusNavigation = false

function handleEditorFocusKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (!target.closest(".markdown-source, .tiptap")) {
    allowFocusNavigation = false
    return
  }
  if (event.key === "Escape") {
    allowFocusNavigation = true
    return
  }
  if (event.key === "Tab" && allowFocusNavigation) {
    // Let the browser move focus without invoking either editor's shortcuts.
    event.stopPropagation()
  }
  if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) {
    allowFocusNavigation = false
  }
}

function indentMarkdown(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing)
    return
  event.preventDefault()
  const field = event.currentTarget as HTMLTextAreaElement
  const { value, selectionStart: start, selectionEnd: end } = field
  if (!event.shiftKey && start === end) {
    field.setRangeText(markdownIndent, start, end, "end")
  } else {
    const lineStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1
    const lastSelected = end > start && value[end - 1] === "\n" ? end - 1 : end
    const lineEnd = value.indexOf("\n", lastSelected)
    const stop = lineEnd === -1 ? value.length : lineEnd
    const lines = value.slice(lineStart, stop)
    const replacement = lines
      .split("\n")
      .map((line) =>
        event.shiftKey
          ? line.replace(/^(?: {1,4}|\t)/, "")
          : markdownIndent + line
      )
      .join("\n")
    field.setRangeText(replacement, lineStart, stop, "select")
    if (start === end) {
      const caret = Math.max(
        lineStart,
        start - (lines.length - replacement.length)
      )
      field.setSelectionRange(caret, caret)
    }
  }
  updateSource(field.value)
}

const editor = useEditor({
  extensions: [
    StarterKit.configure({ link: { openOnClick: false }, underline: false }),
    Markdown,
    TableKit,
    Image.extend({
      addNodeView() {
        return VueNodeViewRenderer(RichEditorImage)
      },
      // Copying a node to HTML must not create an image element that can fetch.
      renderHTML({ node }) {
        return [
          "span",
          {
            "data-documentation-image-src": node.attrs.src,
            "data-documentation-image-title": node.attrs.title,
          },
          node.attrs.alt ?? "",
        ]
      },
      parseHTML() {
        return [
          ...(this.parent?.() ?? []),
          {
            tag: "span[data-documentation-image-src]",
            getAttrs: (element) => ({
              src: element.getAttribute("data-documentation-image-src"),
              title: element.getAttribute("data-documentation-image-title"),
              alt: element.textContent,
            }),
          },
        ]
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
  ],
  // Opening the document must not steal focus or move the scroll position.
  autofocus: false,
  onUpdate: ({ editor }) => {
    if (mode.value === "visual") {
      updateSource(editor.isEmpty ? "" : editor.getMarkdown())
    }
  },
})

function getVisualDocument(editor: Editor, markdown: string) {
  if (!markdown.trim()) return editor.schema.topNodeType.createAndFill()

  const manager = editor.markdown
  if (!manager) return

  try {
    // Use standard GFM to compare meaning independently of Tiptap's schema
    // and permit harmless changes such as table padding or emphasis markers.
    const { Lexer, Parser } = manager.instance
    const options = { gfm: true }
    const original = Lexer.lex(markdown, options)
    if (Object.keys(original.links).length) return

    const imageSources: string[] = []
    let requiresSourceMode = false
    manager.instance.walkTokens(original, (token) => {
      if (token.type === "image") imageSources.push(token.raw)
      // GFM's lexer emits footnote references and definitions as plain text.
      if (
        token.type === "html" ||
        (token.type === "text" &&
          !token.tokens &&
          /\[\^[^\]\n]+\]/.test(token.raw))
      ) {
        requiresSourceMode = true
      }
    })
    if (requiresSourceMode) return

    const document = editor.schema.nodeFromJSON(manager.parse(markdown))
    document.check()
    const roundTrip = Lexer.lex(manager.serialize(document.toJSON()), options)
    const serializedImages: string[] = []
    manager.instance.walkTokens(roundTrip, (token) => {
      if (token.type === "image") serializedImages.push(token.raw)
    })
    // Visual edits must keep image source spelling as well as its meaning.
    if (
      imageSources.length === serializedImages.length &&
      imageSources.every((image, index) => image === serializedImages[index]) &&
      Parser.parse(original, options) === Parser.parse(roundTrip, options)
    ) {
      return document
    }
  } catch {
    // Keep the source editable when the parser or schema cannot represent it.
  }
}

function openVisual() {
  const instance = editor.value
  if (!instance) return

  const document = getVisualDocument(instance, source.value)
  visualUnavailable.value = !document
  mode.value = document ? "visual" : "markdown"
  if (document) instance.commands.setContent(document, { emitUpdate: false })
}

watch(editor, () => {
  if (mode.value === "visual") openVisual()
})

watchEffect(() => {
  editor.value?.setOptions({
    editorProps: {
      handleKeyDown(view, event) {
        const instance = editor.value
        if (
          event.key !== "Tab" ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.isComposing ||
          !instance ||
          instance.isActive("table")
        ) {
          return false
        }

        const { state, dispatch } = view
        const { $from, empty, from, to } = state.selection
        const inCode = instance.isActive("codeBlock")
        for (let depth = $from.depth; !inCode && depth > 0; depth--) {
          const name = $from.node(depth).type.name
          if (name === "listItem" || name === "taskItem") {
            if (event.shiftKey) instance.commands.liftListItem(name)
            else instance.commands.sinkListItem(name)
            return true
          }
        }

        if (!empty) {
          const transaction = state.tr
          state.doc.nodesBetween(from, to, (node, position) => {
            if (!node.isTextblock) return
            const code = node.type.name === "codeBlock"
            const contentStart = position + 1
            const lines = code
              ? node.textContent.split("\n")
              : [node.textContent]
            let lineStart = contentStart
            for (const line of lines) {
              if (
                !code ||
                (lineStart < to && lineStart + line.length >= from)
              ) {
                const mapped = transaction.mapping.map(lineStart)
                if (event.shiftKey) {
                  const indent = code
                    ? line.match(/^ {1,4}/)?.[0]
                    : visualIndent
                  if (indent && line.startsWith(indent)) {
                    transaction.delete(mapped, mapped + indent.length)
                  }
                } else {
                  transaction.insertText(
                    code ? markdownIndent : visualIndent,
                    mapped
                  )
                }
              }
              lineStart += line.length + 1
            }
            return false
          })
          if (transaction.docChanged) dispatch(transaction)
        } else if (!event.shiftKey) {
          dispatch(state.tr.insertText(inCode ? markdownIndent : visualIndent))
        } else {
          const preceding = $from.parent.textBetween(
            Math.max(0, $from.parentOffset - markdownIndent.length),
            $from.parentOffset
          )
          const indent = inCode ? preceding.match(/ {1,4}$/)?.[0] : visualIndent
          if (indent && preceding.endsWith(indent)) {
            dispatch(state.tr.delete(from - indent.length, from))
          }
        }
        return true
      },
      attributes: {
        role: "textbox",
        "aria-label": t("documentation.editor.visual_field"),
        "aria-multiline": "true",
        "aria-describedby": keyboardHintId,
      },
    },
  })
})

function setMode(value: "visual" | "markdown") {
  if (value === mode.value) return
  if (value === "visual") {
    openVisual()
  } else {
    mode.value = value
  }
}

// Do not feed our own updates back into the editor: that resets selection/undo.
watch(
  () => props.modelValue,
  (value) => {
    if (value === source.value) return
    source.value = value
    visualUnavailable.value = false
    if (mode.value === "visual") openVisual()
  }
)

const actions = computed(() => [
  {
    label: t("documentation.editor.bold"),
    text: t("documentation.editor.bold_short"),
    run: () => editor.value?.chain().focus().toggleBold().run(),
  },
  {
    label: t("documentation.editor.italic"),
    text: t("documentation.editor.italic_short"),
    run: () => editor.value?.chain().focus().toggleItalic().run(),
  },
  {
    label: t("documentation.editor.heading"),
    text: "H2",
    run: () => editor.value?.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: t("documentation.editor.bullet_list"),
    text: `• ${t("documentation.editor.list")}`,
    run: () => editor.value?.chain().focus().toggleBulletList().run(),
  },
  {
    label: t("documentation.editor.numbered_list"),
    text: `1. ${t("documentation.editor.list")}`,
    run: () => editor.value?.chain().focus().toggleOrderedList().run(),
  },
  {
    label: t("documentation.editor.inline_code"),
    text: "</>",
    run: () => editor.value?.chain().focus().toggleCode().run(),
  },
  {
    label: t("documentation.editor.code_block"),
    text: t("documentation.editor.code"),
    run: () => editor.value?.chain().focus().toggleCodeBlock().run(),
  },
  {
    label: t("documentation.editor.insert_table"),
    text: t("documentation.editor.table"),
    run: () =>
      editor.value
        ?.chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    label: t("shortcut.general.undo"),
    text: "↶",
    run: () => editor.value?.chain().focus().undo().run(),
  },
  {
    label: t("shortcut.general.redo"),
    text: "↷",
    run: () => editor.value?.chain().focus().redo().run(),
  },
])
</script>

<style scoped>
.documentation-editor {
  @apply flex min-h-0 flex-1 flex-col overflow-hidden text-secondary;
}
.editor-toolbar {
  @apply flex shrink-0 flex-wrap items-center gap-1 border-b border-divider bg-primary p-2;
}
.editor-toolbar button {
  @apply px-3 py-1 rounded text-secondary hover:bg-primaryLight hover:text-secondaryDark;
}
.editor-toolbar button[aria-pressed="true"] {
  @apply bg-primaryLight text-accent;
}
.editor-toolbar button:focus-visible {
  @apply outline outline-1 outline-accent;
}
.editor-toolbar button:disabled {
  @apply cursor-not-allowed opacity-50;
}
.markdown-source {
  @apply block min-h-0 w-full flex-1 resize-none bg-primary p-4 font-mono text-sm text-secondary outline-none;
}
.documentation-editor :deep(.tiptap) {
  @apply min-h-full p-4 text-sm outline-none;
  overflow-wrap: anywhere;
}
.markdown-source:focus-visible,
.documentation-editor :deep(.tiptap:focus-visible) {
  @apply outline outline-1 -outline-offset-1 outline-accent;
}
.documentation-editor :deep(.tiptap p) {
  @apply my-2 leading-relaxed;
}
.documentation-editor :deep(.tiptap h1) {
  @apply text-xl font-semibold my-4 text-secondaryDark;
}
.documentation-editor :deep(.tiptap h2) {
  @apply text-lg font-semibold my-3 text-secondaryDark;
}
.documentation-editor :deep(.tiptap h3),
.documentation-editor :deep(.tiptap h4) {
  @apply text-base font-semibold my-2 text-secondaryDark;
}
.documentation-editor :deep(.tiptap strong) {
  @apply font-bold text-secondaryDark;
}
.documentation-editor :deep(.tiptap em) {
  @apply italic;
}
.documentation-editor :deep(.tiptap ul) {
  @apply list-disc pl-6 my-2;
}
.documentation-editor :deep(.tiptap ol) {
  @apply list-decimal pl-6 my-2;
}
.documentation-editor :deep(.tiptap a) {
  @apply text-accent underline;
}
.documentation-editor :deep(.tiptap code) {
  @apply font-mono bg-primaryLight text-accent rounded px-1;
}
.documentation-editor :deep(.tiptap pre) {
  @apply font-mono bg-primaryLight p-3 my-3 rounded overflow-auto;
}
.documentation-editor :deep(.tiptap pre code) {
  @apply p-0;
}
.documentation-editor :deep(.tiptap blockquote) {
  @apply border-l-4 border-divider pl-4 my-3;
}
.documentation-editor :deep(.tiptap table) {
  @apply w-full border-collapse my-3;
}
.documentation-editor :deep(.tiptap th),
.documentation-editor :deep(.tiptap td) {
  @apply border border-divider px-3 py-2 align-top;
}
.documentation-editor :deep(.tiptap th) {
  @apply bg-primaryLight font-semibold;
}
.documentation-editor :deep(.tiptap .selectedCell) {
  @apply bg-primaryLight;
}
.documentation-editor :deep(.tiptap img) {
  max-width: 100%;
}
.documentation-editor :deep(.tiptap ul[data-type="taskList"]) {
  @apply list-none pl-0;
}
.documentation-editor :deep(.tiptap li[data-type="taskItem"]) {
  @apply flex gap-2;
}
</style>
