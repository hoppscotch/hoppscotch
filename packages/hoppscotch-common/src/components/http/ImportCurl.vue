<template>
  <HoppSmartModal
    v-if="show"
    dialog
    :title="`${t('import.curl')}`"
    @close="hideModal"
  >
    <template #body>
      <div class="rounded border border-dividerLight">
        <div class="flex flex-col">
          <div class="flex items-center justify-between pl-4">
            <label class="truncate font-semibold text-secondaryLight">
              cURL
            </label>
            <div class="flex items-center">
              <HoppButtonSecondary
                v-tippy="{ theme: 'tooltip' }"
                :title="t('action.clear_all')"
                :icon="IconTrash2"
                @click="clearContent()"
              />
              <HoppButtonSecondary
                v-tippy="{ theme: 'tooltip' }"
                :title="t('state.linewrap')"
                :class="{ '!text-accent': WRAP_LINES }"
                :icon="IconWrapText"
                @click.prevent="toggleNestedSetting('WRAP_LINES', 'importCurl')"
              />
              <HoppButtonSecondary
                v-tippy="{ theme: 'tooltip', allowHTML: true }"
                :title="t('action.copy')"
                :icon="copyIcon"
                @click="copyResponse"
              />
            </div>
          </div>
          <div class="h-46">
            <div
              ref="curlEditor"
              class="h-full rounded-b border-t border-dividerLight"
            ></div>
          </div>
        </div>
      </div>
    </template>
    <template #footer>
      <span class="flex space-x-2">
        <HoppButtonPrimary
          ref="importButton"
          :label="`${t('import.import_in_new_tab')}`"
          outline
          @click="handleImportInNewTab"
        />
        <HoppButtonSecondary
          :label="`${t('import.import_in_active_tab')}`"
          outline
          @click="handleImportInActiveTab"
        />
        <HoppButtonSecondary
          :label="`${t('action.cancel')}`"
          outline
          filled
          @click="hideModal"
        />
      </span>
      <span class="flex">
        <HoppButtonSecondary
          :icon="pasteIcon"
          :label="`${t('action.paste')}`"
          filled
          outline
          @click="handlePaste"
        />
      </span>
    </template>
  </HoppSmartModal>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from "vue"
import { refAutoReset } from "@vueuse/core"
import { useCodemirror } from "@composables/codemirror"
import { useI18n } from "@composables/i18n"
import { useToast } from "@composables/toast"
import { parseCurlToHoppRESTReq } from "~/helpers/curl"
import { useCopyResponse } from "~/composables/lens-actions"

import IconWrapText from "~icons/lucide/wrap-text"
import IconClipboard from "~icons/lucide/clipboard"
import IconCheck from "~icons/lucide/check"
import IconTrash2 from "~icons/lucide/trash-2"
import { platform } from "~/platform"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import { useService } from "dioc/vue"
import { useNestedSetting } from "~/composables/settings"
import { toggleNestedSetting } from "~/newstore/settings"
import { EditorView } from "@codemirror/view"

const t = useI18n()

const toast = useToast()

const tabs = useService(WorkspaceTabsService)

const curl = ref("")

const curlEditor = ref<any | null>(null)
const WRAP_LINES = useNestedSetting("WRAP_LINES", "importCurl")

const props = defineProps<{ show: boolean; text: string }>()

useCodemirror(
  curlEditor,
  curl,
  reactive({
    extendedEditorConfig: {
      mode: "application/x-sh",
      placeholder: `${t("request.enter_curl")}`,
      lineWrapping: WRAP_LINES,
    },
    linter: null,
    completer: null,
    environmentHighlights: false,
    onInit: (view: EditorView) => view.focus(),
  })
)

watch(
  () => props.show,
  () => {
    if (props.show) {
      curl.value = props.text.toString()
    }
  },
  { immediate: false }
)

const emit = defineEmits<{
  (e: "hide-modal"): void
}>()

const hideModal = () => {
  emit("hide-modal")
}

const validateCurlInput = (text: string): boolean => {
  // Check if input is empty or contains only whitespace
  if (!text.trim()) {
    toast.error(`${t("error.empty_curl")}`)
    return false
  }
  return true
}

const handleImportInNewTab = () => {
  const text = curl.value

  if (!validateCurlInput(text)) return

  try {
    const req = parseCurlToHoppRESTReq(text)

    // Create a new tab with the imported cURL request
    tabs.createNewTab({
      type: "request",
      request: req,
      isDirty: true,
    })

    // Log the event to analytics
    platform.analytics?.logEvent({
      type: "HOPP_REST_IMPORT_CURL",
    })
  } catch (e) {
    console.error(e)
    toast.error(`${t("error.curl_invalid_format")}`)
  }
  hideModal()
}

const handleImportInActiveTab = () => {
  const text = curl.value

  if (!validateCurlInput(text)) return

  if (tabs.currentActiveTab.value.document.type === "example-response") {
    toast.error(`${t("error.curl_import_example_response_unsupported")}`)
    return
  }

  try {
    const req = parseCurlToHoppRESTReq(text)

    platform.analytics?.logEvent({
      type: "HOPP_REST_IMPORT_CURL",
    })

    // Preserve the existing request id and name when importing cURL
    const currentRequest = tabs.currentActiveTab.value.document.request
    const reqID = currentRequest?.id ?? req.id
    const reqName = currentRequest?.name ?? req.name

    tabs.currentActiveTab.value.document.request = {
      ...req,
      id: reqID,
      // Keep the existing _ref_id so saving updates the original request
      // instead of creating a duplicate
      _ref_id: currentRequest?._ref_id ?? req._ref_id,
      name: reqName,
    }
    tabs.currentActiveTab.value.document.isDirty = true
  } catch (e) {
    console.error(e)
    toast.error(`${t("error.curl_invalid_format")}`)
  }
  hideModal()
}

const pasteIcon = refAutoReset<typeof IconClipboard | typeof IconCheck>(
  IconClipboard,
  1000
)

const handlePaste = async () => {
  try {
    const text = await navigator.clipboard.readText()
    if (text) {
      curl.value = text
      pasteIcon.value = IconCheck
    }
  } catch (e) {
    console.error("Failed to copy: ", e)
    toast.error(t("profile.no_permission").toString())
  }
}

const { copyIcon, copyResponse } = useCopyResponse(curl)

const clearContent = () => {
  curl.value = ""
}
</script>
