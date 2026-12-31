<!-- eslint-disable prettier/prettier -->
<template>
  <HoppSmartModal
    v-if="show"
    dialog
    :title="`${t('collection.save_as')}`"
    @close="hideModal"
  >
    <template #body>
      <div class="flex flex-col">
        <div class="flex gap-1">
          <HoppSmartInput
            v-model="requestName"
            class="flex-grow"
            styles="relative flex"
            placeholder=" "
            :label="t('request.name')"
            input-styles="floating-input"
            @submit="saveRequestAs"
          />
          <HoppButtonSecondary
            v-if="canDoRequestNameGeneration"
            v-tippy="{ theme: 'tooltip' }"
            :icon="IconSparkle"
            :disabled="isGenerateRequestNamePending"
            class="rounded-md"
            :class="{
              'animate-pulse': isGenerateRequestNamePending,
            }"
            :title="t('ai_experiments.generate_request_name')"
            @click="
              async () => {
                await generateRequestName(requestContext)
                submittedFeedback = false
              }
            "
          />
        </div>

        <label class="p-4">
          {{ t("collection.select_location") }}
        </label>
        <CollectionsGraphql
          v-if="mode === 'legacy-graphql'"
          :picked="picked"
          :save-request="true"
          @select="onSelect"
        />
        <Collections
          v-else
          :picked="picked"
          :save-request="true"
          @select="onSelect"
          @update-team="updateTeam"
          @update-collection-type="updateCollectionType"
        />
      </div>
    </template>
    <template #footer>
      <div class="flex justify-between items-center w-full">
        <div class="flex space-x-2">
          <HoppButtonPrimary
            :label="`${t('action.save')}`"
            :loading="modalLoadingState"
            outline
            @click="saveRequestAs"
          />
          <HoppButtonSecondary
            :label="`${t('action.cancel')}`"
            outline
            filled
            @click="hideModal"
          />
        </div>

        <div
          v-if="lastTraceID && !submittedFeedback"
          class="flex items-center gap-2"
        >
          <p>{{ t("ai_experiments.feedback_cta_request_name") }}</p>
          <template v-if="!isSubmitFeedbackPending">
            <HoppButtonSecondary
              :icon="IconThumbsUp"
              outline
              @click="
                async () => {
                  if (lastTraceID) {
                    await submitFeedback('positive', lastTraceID)
                    submittedFeedback = true
                  }
                }
              "
            />
            <HoppButtonSecondary
              :icon="IconThumbsDown"
              outline
              @click="
                async () => {
                  if (lastTraceID) {
                    await submitFeedback('negative', lastTraceID)
                    submittedFeedback = true
                  }
                }
              "
            />
          </template>
          <template v-else>
            <HoppSmartSpinner />
          </template>
        </div>
        <div v-if="submittedFeedback">
          <p>{{ t("ai_experiments.feedback_thank_you") }}</p>
        </div>
      </div>
    </template>
  </HoppSmartModal>
</template>

<script setup lang="ts">
import { useI18n } from "@composables/i18n"
import { useToast } from "@composables/toast"
import {
  HoppGQLRequest,
  HoppRESTRequest,
  generateUniqueRefId,
  isGQLRequest,
} from "@hoppscotch/data"
import { computedWithControl } from "@vueuse/core"
import { useService } from "dioc/vue"
import * as TE from "fp-ts/TaskEither"
import { pipe } from "fp-ts/function"
import { cloneDeep } from "lodash-es"
import { computed, nextTick, reactive, ref, watch } from "vue"
import {
  useRequestNameGeneration,
  useSubmitFeedback,
} from "~/composables/ai-experiments"
import { GQLError } from "~/helpers/backend/GQLClient"
import {
  createRequestInCollection,
  updateTeamRequest,
} from "~/helpers/backend/mutations/TeamRequest"
import { Picked } from "~/helpers/types/HoppPicked"
import {
  cascadeParentCollectionForProperties,
  editGraphqlRequest,
  editRESTRequest,
  findRequestIndexByIdentity,
  getRequestIdentity,
  countRequestIdentityMatches,
  graphqlCollectionStore,
  navigateToFolderWithIndexPath,
  restCollectionStore,
  saveGraphqlRequestAs,
  saveRESTRequestAs,
} from "~/newstore/collections"
import { platform } from "~/platform"
import { GQLTabService } from "~/services/tab/graphql"
import { TeamCollectionsService } from "~/services/team-collection.service"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import { TeamWorkspace } from "~/services/workspace.service"
import IconSparkle from "~icons/lucide/sparkles"
import IconThumbsDown from "~icons/lucide/thumbs-down"
import IconThumbsUp from "~icons/lucide/thumbs-up"
import { handleTokenValidation } from "~/helpers/handleTokenValidation"

const t = useI18n()
const toast = useToast()

const workspaceTabs = useService(WorkspaceTabsService)
const GQLTabs = useService(GQLTabService)
const teamCollectionService = useService(TeamCollectionsService)

type CollectionType =
  | {
      type: "team-collections"
      selectedTeam: TeamWorkspace
    }
  | { type: "my-collections"; selectedTeam: undefined }

const props = withDefaults(
  defineProps<{
    show: boolean
    mode: "workspace" | "legacy-graphql"
    request?: HoppRESTRequest | HoppGQLRequest | null
  }>(),
  {
    show: false,
    mode: "workspace",
    request: null,
  }
)

const emit = defineEmits<{
  (
    event: "edit-request",
    payload: {
      folderPath: string
      requestIndex: string
      request: HoppRESTRequest
    }
  ): void
  (e: "hide-modal"): void
}>()

const gqlRequestName = computedWithControl(
  () => GQLTabs.currentActiveTab.value,
  () => GQLTabs.currentActiveTab.value.document.request.name
)

const workspaceRequestName = computedWithControl(
  () => workspaceTabs.currentActiveTab.value,
  () => {
    const doc = workspaceTabs.currentActiveTab.value.document
    if (doc.type === "request" || doc.type === "gql-request")
      return doc.request.name
    return ""
  }
)

const reqName = computed(() => {
  if (props.request) {
    return props.request.name
  } else if (props.mode === "workspace") {
    return workspaceRequestName.value
  }
  return gqlRequestName.value
})

const requestContext = computed(() => {
  if (props.request) {
    return props.request
  }

  if (props.mode === "workspace") {
    const doc = workspaceTabs.currentActiveTab.value.document
    if (doc.type === "request" || doc.type === "gql-request") {
      return doc.request
    }
  }

  return GQLTabs.currentActiveTab.value.document.request
})

const requestName = ref(reqName.value)

const {
  canDoRequestNameGeneration,
  generateRequestName,
  isGenerateRequestNamePending,
  lastTraceID,
} = useRequestNameGeneration(requestName)

watch(
  () => props.show,
  (newVal) => {
    if (!newVal) {
      submittedFeedback.value = false
      lastTraceID.value = null
    }
  }
)

const submittedFeedback = ref(false)
const { submitFeedback, isSubmitFeedbackPending } = useSubmitFeedback()

watch(
  () => [workspaceTabs.currentActiveTab.value, GQLTabs.currentActiveTab.value],
  () => {
    if (props.mode === "workspace") {
      const doc = workspaceTabs.currentActiveTab.value.document
      if (doc.type === "request" || doc.type === "gql-request") {
        requestName.value = doc.request.name ?? ""
      }
    } else {
      requestName.value =
        GQLTabs.currentActiveTab.value?.document.request.name ?? ""
    }
  }
)

const requestData = reactive({
  name: requestName,
  collectionIndex: undefined as number | undefined,
  folderName: undefined as number | undefined,
  requestIndex: undefined as number | undefined,
})

const collectionsType = ref<CollectionType>({
  type: "my-collections",
  selectedTeam: undefined,
})

const picked = ref<Picked | null>(null)
const pickedRequestRefID = ref<string | undefined>(undefined)
const pickedCollectionRefID = ref<string | undefined>(undefined)
const pickedCollectionIdentityCount = ref(0)
const pickedRequestName = ref<string | undefined>(undefined)
const pickedRequestIdentityCount = ref(0)

const modalLoadingState = ref(false)

// Resets
watch(
  () => requestData.collectionIndex,
  () => {
    requestData.folderName = undefined
    requestData.requestIndex = undefined
  }
)
watch(
  () => requestData.folderName,
  () => {
    requestData.requestIndex = undefined
  }
)

const updateTeam = (newTeam: TeamWorkspace) => {
  collectionsType.value.selectedTeam = newTeam
}

const updateCollectionType = (type: CollectionType["type"]) => {
  collectionsType.value.type = type
}

const onSelect = (pickedVal: Picked | null) => {
  picked.value = pickedVal

  if (pickedVal?.pickedType === "my-collection") {
    const rootCollections = restCollectionStore.value.state
    const identity = pickedVal.collectionRefID ?? getRequestIdentity(rootCollections[pickedVal.collectionIndex])
    pickedCollectionRefID.value = identity
    pickedCollectionIdentityCount.value = identity
      ? countRequestIdentityMatches(rootCollections, identity)
      : 0
  } else if (pickedVal?.pickedType === "gql-my-collection") {
    const rootCollections = graphqlCollectionStore.value.state
    const identity = pickedVal.collectionRefID ?? getRequestIdentity(rootCollections[pickedVal.collectionIndex])
    pickedCollectionRefID.value = identity
    pickedCollectionIdentityCount.value = identity
      ? countRequestIdentityMatches(rootCollections, identity)
      : 0
  } else {
    pickedCollectionRefID.value = undefined
    pickedCollectionIdentityCount.value = 0
  }
  pickedRequestRefID.value = undefined
  pickedRequestName.value = undefined
  pickedRequestIdentityCount.value = 0
  if (pickedVal?.pickedType === "my-request") {
    const folderRequests = navigateToFolderWithIndexPath(
      restCollectionStore.value.state,
      pickedVal.folderPath.split("/").map((x) => parseInt(x))
    )?.requests
    const target = folderRequests?.[pickedVal.requestIndex]
    let identity = getRequestIdentity(target)
    if (!identity && target) {
      const newId = generateUniqueRefId("req")
      editRESTRequest(pickedVal.folderPath, pickedVal.requestIndex, {
        ...target,
        _ref_id: newId,
      })
      identity = newId
    }
    pickedRequestRefID.value = identity
    pickedRequestIdentityCount.value = identity
      ? countRequestIdentityMatches(folderRequests ?? [], identity)
      : 0
    pickedRequestName.value = target?.name
  } else if (pickedVal?.pickedType === "gql-my-request") {
    const folderRequests = navigateToFolderWithIndexPath(
      graphqlCollectionStore.value.state,
      pickedVal.folderPath.split("/").map((x) => parseInt(x))
    )?.requests
    const target = folderRequests?.[pickedVal.requestIndex]
    let identity = getRequestIdentity(target)
    if (!identity && target) {
      const newId = generateUniqueRefId("req")
      editGraphqlRequest(pickedVal.folderPath, pickedVal.requestIndex, {
        ...target,
        _ref_id: newId,
      } as HoppGQLRequest)
      identity = newId
    }
    pickedRequestRefID.value = identity
    pickedRequestIdentityCount.value = identity
      ? countRequestIdentityMatches(folderRequests ?? [], identity)
      : 0
    pickedRequestName.value = target?.name
  }
}

const applyTargetRequestIdentity = (
  request: HoppRESTRequest | HoppGQLRequest,
  targetRequest: HoppRESTRequest | HoppGQLRequest | undefined
) => {
  if (targetRequest && "_ref_id" in targetRequest && targetRequest._ref_id) {
    request._ref_id = targetRequest._ref_id
  } else {
    delete request._ref_id
  }

  if (targetRequest?.id) {
    request.id = targetRequest.id
  } else {
    delete request.id
  }
}

const resolvePickedRequestIndex = (
  folderRequests:
    ReadonlyArray<{ _ref_id?: string; id?: string; name?: string }> | undefined
): number | null => {
  const pickedVal = picked.value
  if (
    !folderRequests ||
    !pickedVal ||
    (pickedVal.pickedType !== "my-request" &&
      pickedVal.pickedType !== "gql-my-request")
  ) {
    return null
  }
  const pickedIndex = pickedVal.requestIndex
  if (pickedRequestRefID.value) {
    const resolved = findRequestIndexByIdentity(
      folderRequests,
      pickedRequestRefID.value,
      pickedIndex,
      pickedRequestIdentityCount.value
    )
    return resolved === -1 ? null : resolved
  }
  if (pickedRequestName.value) {
    return folderRequests[pickedIndex]?.name === pickedRequestName.value
      ? pickedIndex
      : null
  }
  return null
}

const saveRequestAs = async () => {
  const isValidToken = await handleTokenValidation()
  if (!isValidToken) return

  if (!requestName.value) {
    toast.error(`${t("error.empty_req_name")}`)
    return
  }
  if (picked.value === null) {
    toast.error(`${t("collection.select")}`)
    return
  }

  const requestUpdated = (() => {
    if (props.mode === "workspace") {
      const doc = workspaceTabs.currentActiveTab.value.document
      if (doc.type === "request" || doc.type === "gql-request") {
        return cloneDeep(doc.request)
      }
      return null
    }
    return cloneDeep(GQLTabs.currentActiveTab.value.document.request)
  })()

  if (!requestUpdated) return

  requestUpdated.name = requestName.value

  // New entries need a fresh `_ref_id` and no `id`; otherwise sync would edit the original row instead of creating a new one.
  const isNewCollectionEntry =
    picked.value.pickedType === "my-collection" ||
    picked.value.pickedType === "my-folder" ||
    picked.value.pickedType === "teams-collection" ||
    picked.value.pickedType === "teams-folder" ||
    picked.value.pickedType === "gql-my-collection" ||
    picked.value.pickedType === "gql-my-folder"

  if (isNewCollectionEntry) {
    requestUpdated._ref_id = generateUniqueRefId("req")
    delete requestUpdated.id
  } else if (!requestUpdated._ref_id) {
    requestUpdated._ref_id = generateUniqueRefId("req")
  }

  if (picked.value.pickedType === "my-collection") {
    const resolvedCollectionIndex = findRequestIndexByIdentity(
      restCollectionStore.value.state,
      pickedCollectionRefID.value,
      picked.value.collectionIndex,
      pickedCollectionIdentityCount.value
    )
    if (pickedCollectionRefID.value && resolvedCollectionIndex === -1) {
      toast.error(t("error.request_changed_in_another_tab"))
      return
    }
    const collectionIndex = pickedCollectionRefID.value
      ? resolvedCollectionIndex
      : picked.value.collectionIndex
    const insertionIndex = saveRESTRequestAs(
      `${collectionIndex}`,
      requestUpdated
    )

    const folderPath = `${collectionIndex}`

    if (isGQLRequest(requestUpdated)) {
      workspaceTabs.currentActiveTab.value.document = {
        type: "gql-request",
        request: requestUpdated as HoppGQLRequest,
        isDirty: false,
        cursorPosition: 0,
        saveContext: {
          originLocation: "user-collection",
          folderPath,
          requestIndex: insertionIndex,
          requestRefID: requestUpdated._ref_id ?? requestUpdated.id,
          exampleID: undefined,
        },
        inheritedProperties: cascadeParentCollectionForProperties(
          folderPath,
          "rest"
        ),
      }
    } else {
      if (workspaceTabs.currentActiveTab.value.document.type !== "request")
        return

      workspaceTabs.currentActiveTab.value.document = {
        request: requestUpdated as HoppRESTRequest,
        isDirty: false,
        type: "request",
        saveContext: {
          originLocation: "user-collection",
          folderPath,
          requestIndex: insertionIndex,
          requestRefID: requestUpdated._ref_id ?? requestUpdated.id,
          exampleID: undefined,
        },
      }

      workspaceTabs.currentActiveTab.value.document.inheritedProperties =
        cascadeParentCollectionForProperties(folderPath, "rest")
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: true,
      platform: isGQLRequest(requestUpdated) ? "gql" : "rest",
      workspaceType: "personal",
    })

    requestSaved()
  } else if (picked.value.pickedType === "my-folder") {
    const insertionIndex = saveRESTRequestAs(
      picked.value.folderPath,
      requestUpdated
    )

    if (isGQLRequest(requestUpdated)) {
      workspaceTabs.currentActiveTab.value.document = {
        type: "gql-request",
        request: requestUpdated as HoppGQLRequest,
        isDirty: false,
        cursorPosition: 0,
        saveContext: {
          originLocation: "user-collection",
          folderPath: picked.value.folderPath,
          requestIndex: insertionIndex,
          requestRefID: requestUpdated._ref_id ?? requestUpdated.id,
        },
        inheritedProperties: cascadeParentCollectionForProperties(
          picked.value.folderPath,
          "rest"
        ),
      }
    } else {
      workspaceTabs.currentActiveTab.value.document = {
        request: requestUpdated as HoppRESTRequest,
        isDirty: false,
        type: "request",
        saveContext: {
          originLocation: "user-collection",
          folderPath: picked.value.folderPath,
          requestIndex: insertionIndex,
          requestRefID: requestUpdated._ref_id ?? requestUpdated.id,
        },
      }

      workspaceTabs.currentActiveTab.value.document.inheritedProperties =
        cascadeParentCollectionForProperties(picked.value.folderPath, "rest")
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: true,
      platform: isGQLRequest(requestUpdated) ? "gql" : "rest",
      workspaceType: "personal",
    })

    requestSaved()
  } else if (picked.value.pickedType === "my-request") {
    // Overwriting replaces the target's content, not its identity — keep the
    // target's own `_ref_id` and backend `id` so its tabs stay bound to it and
    // the source doesn't share identity with the copy
    const folderRequests = navigateToFolderWithIndexPath(
      restCollectionStore.value.state,
      picked.value.folderPath.split("/").map((x) => parseInt(x))
    )?.requests

    const resolvedIndex = resolvePickedRequestIndex(folderRequests)

    if (resolvedIndex === null) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      return
    }

    const targetRequest = folderRequests?.[resolvedIndex]

    // Delete rather than assign undefined — an explicit undefined key survives
    // into the store and not every sync backend tolerates it
    applyTargetRequestIdentity(requestUpdated, targetRequest)

    editRESTRequest(picked.value.folderPath, resolvedIndex, requestUpdated)

    if (isGQLRequest(requestUpdated)) {
      workspaceTabs.currentActiveTab.value.document = {
        type: "gql-request",
        request: requestUpdated as HoppGQLRequest,
        isDirty: false,
        cursorPosition: 0,
        saveContext: {
          originLocation: "user-collection",
          folderPath: picked.value.folderPath,
          requestIndex: resolvedIndex,
          requestRefID: requestUpdated._ref_id ?? requestUpdated.id,
        },
        inheritedProperties: cascadeParentCollectionForProperties(
          picked.value.folderPath,
          "rest"
        ),
      }
    } else {
      workspaceTabs.currentActiveTab.value.document = {
        request: requestUpdated as HoppRESTRequest,
        isDirty: false,
        type: "request",
        saveContext: {
          originLocation: "user-collection",
          folderPath: picked.value.folderPath,
          requestIndex: resolvedIndex,
          requestRefID: requestUpdated._ref_id ?? requestUpdated.id,
        },
      }

      workspaceTabs.currentActiveTab.value.document.inheritedProperties =
        cascadeParentCollectionForProperties(picked.value.folderPath, "rest")
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: false,
      platform: isGQLRequest(requestUpdated) ? "gql" : "rest",
      workspaceType: "personal",
    })

    requestSaved()
  } else if (picked.value.pickedType === "teams-collection") {
    updateTeamCollectionOrFolder(picked.value.collectionID, requestUpdated)

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: true,
      platform: isGQLRequest(requestUpdated) ? "gql" : "rest",
      workspaceType: "team",
    })
  } else if (picked.value.pickedType === "teams-folder") {
    updateTeamCollectionOrFolder(picked.value.folderID, requestUpdated)

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: true,
      platform: isGQLRequest(requestUpdated) ? "gql" : "rest",
      workspaceType: "team",
    })
  } else if (picked.value.pickedType === "teams-request") {
    if (
      collectionsType.value.type !== "team-collections" ||
      !collectionsType.value.selectedTeam
    )
      throw new Error("Collections Type mismatch")

    modalLoadingState.value = true

    const data = {
      request: JSON.stringify(requestUpdated),
      title: requestUpdated.name,
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: false,
      platform: isGQLRequest(requestUpdated) ? "gql" : "rest",
      workspaceType: "team",
    })

    pipe(
      updateTeamRequest(picked.value.requestID, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          requestSaved()
        }
      )
    )()
  } else if (picked.value.pickedType === "gql-my-request") {
    const folderRequests = navigateToFolderWithIndexPath(
      graphqlCollectionStore.value.state,
      picked.value.folderPath.split("/").map((x) => parseInt(x))
    )?.requests

    const resolvedIndex = resolvePickedRequestIndex(folderRequests)

    if (resolvedIndex === null) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      return
    }

    const targetRequest = folderRequests?.[resolvedIndex]

    // Overwrite keeps the target's identity so the tab stays bound to the
    // request it replaced rather than the source it was copied from.
    applyTargetRequestIdentity(
      requestUpdated,
      targetRequest as HoppGQLRequest | undefined
    )

    editGraphqlRequest(
      picked.value.folderPath,
      resolvedIndex,
      requestUpdated as HoppGQLRequest
    )

    const requestRefID = requestUpdated._ref_id ?? requestUpdated.id
    GQLTabs.currentActiveTab.value.document = {
      request: requestUpdated as HoppGQLRequest,
      isDirty: false,
      saveContext: {
        originLocation: "user-collection",
        folderPath: picked.value.folderPath,
        requestIndex: resolvedIndex,
        ...(requestRefID ? { requestRefID } : {}),
      },
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: false,
      platform: "gql",
      workspaceType: "team",
    })

    GQLTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(picked.value.folderPath, "graphql")

    requestSaved("GQL")
  } else if (picked.value.pickedType === "gql-my-folder") {
    // TODO: Check for GQL request ?
    const insertionIndex = saveGraphqlRequestAs(
      picked.value.folderPath,
      requestUpdated as HoppGQLRequest
    )

    const requestRefID = requestUpdated._ref_id ?? requestUpdated.id
    GQLTabs.currentActiveTab.value.document = {
      request: requestUpdated as HoppGQLRequest,
      isDirty: false,
      saveContext: {
        originLocation: "user-collection",
        folderPath: picked.value.folderPath,
        requestIndex: insertionIndex,
        ...(requestRefID ? { requestRefID } : {}),
      },
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: true,
      platform: "gql",
      workspaceType: "team",
    })

    GQLTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(picked.value.folderPath, "graphql")

    requestSaved("GQL")
  } else if (picked.value.pickedType === "gql-my-collection") {
    // TODO: Check for GQL request ?
    const resolvedCollectionIndex = findRequestIndexByIdentity(
      graphqlCollectionStore.value.state,
      pickedCollectionRefID.value,
      picked.value.collectionIndex,
      pickedCollectionIdentityCount.value
    )
    if (pickedCollectionRefID.value && resolvedCollectionIndex === -1) {
      toast.error(t("error.request_changed_in_another_tab"))
      return
    }
    const collectionIndex = pickedCollectionRefID.value
      ? resolvedCollectionIndex
      : picked.value.collectionIndex
    const insertionIndex = saveGraphqlRequestAs(
      `${collectionIndex}`,
      requestUpdated as HoppGQLRequest
    )

    const requestRefID = requestUpdated._ref_id ?? requestUpdated.id
    GQLTabs.currentActiveTab.value.document = {
      request: requestUpdated as HoppGQLRequest,
      isDirty: false,
      saveContext: {
        originLocation: "user-collection",
        folderPath: `${collectionIndex}`,
        requestIndex: insertionIndex,
        ...(requestRefID ? { requestRefID } : {}),
      },
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      createdNow: true,
      platform: "gql",
      workspaceType: "team",
    })

    GQLTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(
        `${collectionIndex}`,
        "graphql"
      )

    requestSaved("GQL")
  }
}

/**
 * Updates a team collection or folder and sets the save context to the updated request
 * @param collectionID - ID of the collection or folder
 * @param requestUpdated - Updated request
 */
const updateTeamCollectionOrFolder = (
  collectionID: string,
  requestUpdated: HoppRESTRequest | HoppGQLRequest
) => {
  if (
    collectionsType.value.type !== "team-collections" ||
    !collectionsType.value.selectedTeam
  )
    throw new Error("Collections Type mismatch")

  modalLoadingState.value = true

  const data = {
    title: requestUpdated.name,
    request: JSON.stringify(requestUpdated),
    teamID: collectionsType.value.selectedTeam.teamID,
  }
  pipe(
    createRequestInCollection(collectionID, data),
    TE.match(
      (err: GQLError<string>) => {
        toast.error(`${getErrorMessage(err)}`)
        modalLoadingState.value = false
      },
      (result) => {
        const { createRequestInCollection } = result

        const saveContext = {
          originLocation: "team-collection" as const,
          requestID: createRequestInCollection.id,
          collectionID: createRequestInCollection.collection.id,
          teamID: createRequestInCollection.collection.team.id,
        }

        // Cascade team folder auth/headers/variables onto the saved tab —
        // without this, inherited auth doesn't apply until reload
        const inheritedProperties =
          teamCollectionService.cascadeParentCollectionForProperties(
            collectionID
          )

        if (isGQLRequest(requestUpdated)) {
          workspaceTabs.currentActiveTab.value.document = {
            type: "gql-request",
            request: requestUpdated as HoppGQLRequest,
            isDirty: false,
            cursorPosition: 0,
            saveContext,
            inheritedProperties,
          }
        } else {
          workspaceTabs.currentActiveTab.value.document = {
            type: "request",
            request: requestUpdated as HoppRESTRequest,
            isDirty: false,
            saveContext,
            inheritedProperties,
          }
        }

        modalLoadingState.value = false
        requestSaved()
      }
    )
  )()
}

const requestSaved = (tab: "REST" | "GQL" = "REST") => {
  toast.success(`${t("request.added")}`)
  nextTick(() => {
    if (tab === "REST") {
      workspaceTabs.currentActiveTab.value.document.isDirty = false
    } else {
      GQLTabs.currentActiveTab.value.document.isDirty = false
    }
  })
  hideModal()
}

const hideModal = () => {
  picked.value = null
  pickedCollectionRefID.value = undefined
  pickedCollectionIdentityCount.value = 0
  emit("hide-modal")
}

const getErrorMessage = (err: GQLError<string>) => {
  console.error(err)
  if (err.type === "network_error") {
    return t("error.network_error")
  }
  switch (err.error) {
    case "team_coll/short_title":
      return t("collection.name_length_insufficient")
    case "team/invalid_coll_id":
      return t("team.invalid_id")
    case "team/not_required_role":
      return t("profile.no_permission")
    case "team_req/not_required_role":
      return t("profile.no_permission")
    case "Forbidden resource":
      return t("profile.no_permission")
    case "team/legacy_workspace_blocked":
      return t("team.legacy_workspace_blocked")
    case "legacy_workspace/migration_in_progress":
      return t("team.migration_in_progress")
    default:
      return t("error.something_went_wrong")
  }
}
</script>
