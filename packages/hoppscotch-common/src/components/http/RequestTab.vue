<template>
  <AppPaneLayout
    class="min-h-0 flex-1"
    layout-id="rest-primary"
    :primary-only="
      canEditDocumentation &&
      tab.document.optionTabPreference === 'documentation'
    "
  >
    <template #primary>
      <HttpRequest v-model="tab" />
      <HttpRequestOptions
        v-model="tab.document.request"
        v-model:option-tab="tab.document.optionTabPreference!"
        v-model:inherited-properties="tab.document.inheritedProperties"
        :allow-documentation-editing="canEditDocumentation"
        :envs="resolvedEnvs"
      />
    </template>
    <template #secondary>
      <HttpResponse
        v-model:document="tab.document"
        :tab-id="tab.id"
        :is-embed="false"
      />
    </template>
  </AppPaneLayout>
</template>

<script setup lang="ts">
import { watch, computed, isReadonly } from "vue"
import { useVModel } from "@vueuse/core"
import { cloneDeep } from "lodash-es"
import { isEqualHoppRESTRequest } from "@hoppscotch/data"
import { isRight } from "fp-ts/Either"
import { useService } from "dioc/vue"
import { HoppTab } from "~/services/tab"
import { HoppRequestDocument } from "~/helpers/tab/document"
import { useReadonlyStream } from "@composables/stream"
import {
  aggregateEnvsWithCurrentValue$,
  getAggregateEnvsWithCurrentValue,
} from "~/newstore/environments"
import { getEffectiveVariablesForRequest } from "~/helpers/utils/environments"
import { TeamAccessRole } from "~/helpers/backend/graphql"
import { getSingleRequest } from "~/helpers/teams/TeamRequest"
import { WorkspaceService } from "~/services/workspace.service"

const props = defineProps<{ modelValue: HoppTab<HoppRequestDocument> }>()

const emit = defineEmits<{
  (e: "update:modelValue", val: HoppTab<HoppRequestDocument>): void
}>()

const tab = useVModel(props, "modelValue", emit)

const workspaceService = useService(WorkspaceService)
const teamList = useReadonlyStream(
  workspaceService.acquireTeamListAdapter(null).teamList$,
  []
)

const canEditDocumentation = computed(() => {
  if (isReadonly(tab.value.document.request)) return false
  const context = tab.value.document.saveContext
  if (context?.originLocation !== "team-collection") return true

  // Tabs can outlive workspace switches. Check the saved request's team.
  const role = teamList.value.find((team) => team.id === context.teamID)?.myRole
  return role === TeamAccessRole.Owner || role === TeamAccessRole.Editor
})

// Older tabs may only have a request ID. Leave editing off until the backend
// identifies the owning team.
watch(
  [() => tab.value.document.saveContext, teamList],
  async ([context, teams], _, onCleanup) => {
    if (
      context?.originLocation !== "team-collection" ||
      context.teamID ||
      !teams.length
    ) {
      return
    }

    let current = true
    onCleanup(() => {
      current = false
    })
    try {
      const result = await getSingleRequest(context.requestID)
      if (
        current &&
        tab.value.document.saveContext === context &&
        isRight(result)
      ) {
        const savedRequest = result.right.request
        if (savedRequest?.id === context.requestID)
          context.teamID = savedRequest.teamID
      }
    } catch {
      // Editing stays unavailable when the team cannot be verified.
    }
  },
  { immediate: true }
)

const envs = useReadonlyStream(
  aggregateEnvsWithCurrentValue$,
  getAggregateEnvsWithCurrentValue()
)

const resolvedEnvs = computed(() => {
  // `showSecretCollectionValues = false` keeps inherited collection secrets
  // masked in this display list (consumed by the headers/auth preview and the
  // request field editors), matching the other display/preview consumers.
  // Execution/resolution callers (codegen, auth request builder) keep the
  // default `true` because they need the resolved value, not a mask.
  return getEffectiveVariablesForRequest(
    tab.value.document.request.requestVariables,
    tab.value.document.inheritedProperties?.variables,
    envs.value,
    false
  )
})

// TODO: Come up with a better dirty check
let oldRequest = cloneDeep(tab.value.document.request)
watch(
  () => tab.value.document.request,
  (updatedValue) => {
    if (
      !tab.value.document.isDirty &&
      !isEqualHoppRESTRequest(oldRequest, updatedValue)
    ) {
      tab.value.document.isDirty = true
    }

    oldRequest = cloneDeep(updatedValue)
  },
  { deep: true }
)
</script>
