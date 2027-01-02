<template>
  <HoppSmartTabs
    v-model="selectedOptionTab"
    :class="{ 'min-h-0': selectedOptionTab === 'documentation' }"
    :content-styles="
      selectedOptionTab === 'documentation'
        ? '!grid !h-auto min-h-0 flex-1 grid-rows-[minmax(0,1fr)] overflow-hidden'
        : ''
    "
    styles="sticky overflow-x-auto flex-shrink-0 bg-primary top-upperMobilePrimaryStickyFold sm:top-upperPrimaryStickyFold z-10"
    render-inactive-tabs
  >
    <HoppSmartTab
      v-if="canEditDocumentation && showTab('documentation')"
      :id="'documentation'"
      :label="`${t('tab.documentation')}`"
      :indicator="Boolean(requestDescription.trim())"
    >
      <DocumentationEditor
        v-if="selectedOptionTab === 'documentation'"
        v-model="requestDescription"
        :placeholder="t('documentation.add_request_description')"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showTab('params')"
      :id="'params'"
      :label="`${t('tab.parameters')}`"
      :info="`${newActiveParamsCount}`"
    >
      <HttpParameters
        v-model="request.params"
        :envs="envs"
        :scoped-envs="scopedEnvs"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showTab('bodyParams')"
      :id="'bodyParams'"
      :label="`${t('tab.body')}`"
      :indicator="isBodyFilled"
    >
      <HttpBody
        v-model:headers="request.headers"
        v-model:body="request.body"
        :envs="envs"
        :scoped-envs="scopedEnvs"
        @change-tab="changeOptionTab"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showTab('headers')"
      :id="'headers'"
      :label="`${t('tab.headers')}`"
      :info="`${newActiveHeadersCount}`"
    >
      <HttpHeaders
        v-model="request"
        :inherited-properties="inheritedProperties"
        :envs="envs"
        :scoped-envs="scopedEnvs"
        @change-tab="changeOptionTab"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showTab('authorization')"
      :id="'authorization'"
      :label="`${t('tab.authorization')}`"
    >
      <HttpAuthorization
        v-model="request.auth"
        :inherited-properties="inheritedProperties"
        :envs="envs"
        :scoped-envs="scopedEnvs"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showPreRequestScriptTab"
      :id="'preRequestScript'"
      :label="`${t('tab.pre_request_script')}`"
      :indicator="
        ('preRequestScript' in request &&
          hasActualScript(request.preRequestScript)) ||
        hasInheritedPreRequestScripts
      "
    >
      <HttpPreRequestScript
        v-if="'preRequestScript' in request"
        v-model="request.preRequestScript"
        :is-active="selectedOptionTab === 'preRequestScript'"
        :inherited-properties="inheritedProperties"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showTestsTab"
      :id="'tests'"
      :label="`${t('tab.post_request_script')}`"
      :indicator="
        ('testScript' in request && hasActualScript(request.testScript)) ||
        hasInheritedTestScripts
      "
    >
      <HttpTests
        v-if="'testScript' in request"
        v-model="request.testScript"
        :is-active="selectedOptionTab === 'tests'"
        :inherited-properties="inheritedProperties"
      />
    </HoppSmartTab>
    <HoppSmartTab
      v-if="showTab('requestVariables')"
      :id="'requestVariables'"
      :label="`${t('tab.variables')}`"
      :info="`${newActiveRequestVariablesCount}`"
      :align-last="true"
    >
      <HttpRequestVariables v-model="request.requestVariables" />
    </HoppSmartTab>
  </HoppSmartTabs>
</template>

<script setup lang="ts">
import { useI18n } from "@composables/i18n"
import {
  HoppRESTRequest,
  HoppRESTResponseOriginalRequest,
} from "@hoppscotch/data"
import { useVModel } from "@vueuse/core"
import { computed, defineAsyncComponent, isReadonly } from "vue"

import { defineActionHandler } from "~/helpers/actions"
import { hasActualScript } from "@hoppscotch/js-sandbox/scripting"
import { HoppInheritedProperty } from "~/helpers/types/HoppInheritedProperties"
import { AggregateEnvironment } from "~/newstore/environments"

const DocumentationEditor = defineAsyncComponent(
  () => import("~/components/collections/documentation/RichEditor.vue")
)

const _VALID_OPTION_TABS = [
  "documentation",
  "params",
  "bodyParams",
  "headers",
  "authorization",
  "preRequestScript",
  "tests",
  "requestVariables",
] as const

export type RESTOptionTabs = (typeof _VALID_OPTION_TABS)[number]

const t = useI18n()

// v-model integration with props and emit
const props = withDefaults(
  defineProps<{
    modelValue: HoppRESTRequest | HoppRESTResponseOriginalRequest
    optionTab: RESTOptionTabs
    allowDocumentationEditing?: boolean
    properties?: string[]
    inheritedProperties?: HoppInheritedProperty
    envs?: AggregateEnvironment[]
    // Embed-only codemirror scope — `envs` alone must keep workspace editors live
    scopedEnvs?: AggregateEnvironment[]
  }>(),
  {
    optionTab: "params",
    scopedEnvs: undefined,
  }
)

const emit = defineEmits<{
  (e: "update:modelValue", value: HoppRESTRequest): void
  (e: "update:optionTab", value: RESTOptionTabs): void
}>()

const request = useVModel(props, "modelValue", emit)
const optionTab = useVModel(props, "optionTab", emit)

const canEditDocumentation = computed(
  () =>
    props.allowDocumentationEditing &&
    !isReadonly(request.value) &&
    "description" in request.value &&
    "responses" in request.value
)

const selectedOptionTab = computed({
  get: () => {
    if (optionTab.value !== "documentation" || canEditDocumentation.value) {
      return optionTab.value
    }
    return (
      _VALID_OPTION_TABS.find(
        (tab) => tab !== "documentation" && showTab(tab)
      ) ?? "params"
    )
  },
  set: (tab: RESTOptionTabs) => {
    if (tab !== "documentation" || canEditDocumentation.value)
      optionTab.value = tab
  },
})

const requestDescription = computed({
  get: () =>
    "description" in request.value ? (request.value.description ?? "") : "",
  set: (description: string) => {
    if (canEditDocumentation.value && "description" in request.value) {
      request.value.description = description || null
    }
  },
})

// Treat both `undefined` and `[]` as "no filter — show everything". The
// embed customize flow can persist an empty options array when the share-er
// disables all toggles; without this guard a `.includes()` returns false
// for every tab and the embed renders a blank options panel.
const hasPropertyFilter = computed(
  () => Array.isArray(props.properties) && props.properties.length > 0
)

const showTab = (id: RESTOptionTabs) => {
  if (!hasPropertyFilter.value) return true
  return props.properties!.includes(id)
}

const showPreRequestScriptTab = computed(() => {
  if (!hasPropertyFilter.value) return "preRequestScript" in request.value
  return props.properties!.includes("preRequestScript")
})

const showTestsTab = computed(() => {
  if (!hasPropertyFilter.value) return "testScript" in request.value
  return props.properties!.includes("tests")
})

const changeOptionTab = (e: RESTOptionTabs) => {
  selectedOptionTab.value = e
}

const newActiveParamsCount = computed(() => {
  const count = request.value.params.filter(
    (x) => x.active && (x.key || x.value)
  ).length

  return count ? count : null
})

const newActiveHeadersCount = computed(() => {
  const count = request.value.headers.filter(
    (x) => x.active && (x.key || x.value)
  ).length

  return count ? count : null
})

const newActiveRequestVariablesCount = computed(() => {
  const count = request.value.requestVariables.filter(
    (x) => x.active && (x.key || x.value)
  ).length
  return count ? count : null
})

const isBodyFilled = computed(() => {
  return Boolean(request.value.body.body && request.value.body.body.length > 0)
})

const hasInheritedPreRequestScripts = computed(() => {
  return (
    props.inheritedProperties?.scripts?.some((script) =>
      hasActualScript(script.preRequestScript)
    ) ?? false
  )
})

const hasInheritedTestScripts = computed(() => {
  return (
    props.inheritedProperties?.scripts?.some((script) =>
      hasActualScript(script.testScript)
    ) ?? false
  )
})

defineActionHandler("request.open-tab", ({ tab }) => {
  selectedOptionTab.value = tab as RESTOptionTabs
})
</script>
