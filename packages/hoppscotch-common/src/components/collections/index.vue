<template>
  <div
    :class="{
      'rounded border border-divider': saveRequest,
      'bg-primaryDark':
        draggingToRoot && currentReorderingStatus.type !== 'request',
    }"
    class="flex-1"
    @drop.prevent="dropToRoot"
    @dragover.prevent="draggingToRoot = true"
    @dragend="draggingToRoot = false"
  >
    <div
      class="sticky z-10 flex flex-shrink-0 flex-col overflow-x-auto bg-primary border-b border-dividerLight"
      :class="{ 'rounded-t': saveRequest }"
      :style="
        saveRequest ? 'top: calc(-1 * var(--line-height-body))' : 'top: 0'
      "
    >
      <WorkspaceCurrent :section="t('tab.collections')" />
      <input
        v-model="filterTexts"
        type="search"
        autocomplete="off"
        class="flex w-full bg-transparent px-4 py-2 h-8"
        :placeholder="t('action.search')"
      />
    </div>
    <CollectionsMyCollections
      v-if="collectionsType.type === 'my-collections'"
      :collections-type="collectionsType"
      :filtered-collections="filteredCollections"
      :filter-text="filterTexts"
      :save-request="saveRequest"
      :picked="picked"
      @run-collection="
        runCollectionHandler({
          type: 'my-collections',
          collectionID: $event.collection._ref_id,
          collectionIndex: $event.collectionIndex,
        })
      "
      @add-folder="addFolder"
      @add-request="addRequest"
      @add-gql-request="addGqlRequest"
      @edit-request="editRequest"
      @edit-collection="editCollection"
      @edit-folder="editFolder"
      @edit-response="editResponse"
      @drop-request="dropRequest"
      @drop-collection="dropCollection"
      @display-modal-add="displayModalAdd(true)"
      @display-modal-import-export="
        displayModalImportExport(true, 'my-collections')
      "
      @duplicate-collection="duplicateCollection"
      @open-documentation="openDocumentation"
      @open-request-documentation="openRequestDocumentation"
      @duplicate-request="duplicateRequest"
      @duplicate-response="duplicateResponse"
      @edit-properties="editProperties"
      @create-mock-server="createMockServer"
      @export-data="exportData"
      @remove-collection="removeCollection"
      @remove-folder="removeFolder"
      @remove-request="removeRequest"
      @remove-response="removeResponse"
      @share-request="shareRequest"
      @add-example="addExample"
      @select="selectPicked"
      @select-response="selectResponse"
      @select-request="selectRequest"
      @sort-collections="sortCollections"
      @update-request-order="updateRequestOrder"
      @update-collection-order="updateCollectionOrder"
    />

    <CollectionsTeamCollections
      v-else
      :collections-type="collectionsType"
      :team-collection-list="
        filterTexts.length > 0 ? teamsSearchResults : teamCollections
      "
      :team-loading-collections="
        filterTexts.length > 0
          ? collectionsBeingLoadedFromSearch
          : teamCollectionService.loadingCollections.value
      "
      :filter-text="filterTexts"
      :export-loading="exportLoading"
      :duplicate-request-loading="duplicateRequestLoading"
      :duplicate-collection-loading="duplicateCollectionLoading"
      :save-request="saveRequest"
      :picked="picked"
      :collection-move-loading="collectionMoveLoading"
      :request-move-loading="requestMoveLoading"
      @add-request="addRequest"
      @add-gql-request="addGqlRequest"
      @add-folder="addFolder"
      @collection-click="handleCollectionClick"
      @duplicate-collection="duplicateCollection"
      @duplicate-request="duplicateRequest"
      @duplicate-response="duplicateResponse"
      @drop-request="dropRequest"
      @drop-collection="dropCollection"
      @display-modal-add="displayModalAdd(true)"
      @display-modal-import-export="displayModalImportExport(true)"
      @edit-collection="editCollection"
      @edit-folder="editFolder"
      @edit-request="editRequest"
      @edit-response="editResponse"
      @edit-properties="editProperties"
      @open-documentation="openDocumentation"
      @open-request-documentation="openRequestDocumentation"
      @create-mock-server="createTeamMockServer"
      @export-data="exportData"
      @expand-team-collection="expandTeamCollection"
      @remove-collection="removeCollection"
      @remove-folder="removeFolder"
      @remove-request="removeRequest"
      @remove-response="removeResponse"
      @add-example="addExample"
      @run-collection="
        runCollectionHandler({
          type: 'team-collections',
          collectionID: $event.collectionID,
          path: $event.path,
        })
      "
      @share-request="shareRequest"
      @select-request="selectRequest"
      @sort-collections="sortCollections"
      @select-response="selectResponse"
      @select="selectPicked"
      @update-request-order="updateRequestOrder"
      @update-collection-order="updateCollectionOrder"
    />
    <div
      class="py-15 hidden flex-1 flex-col items-center justify-center bg-primaryDark px-4 text-secondaryLight"
      :class="{
        '!flex': draggingToRoot && currentReorderingStatus.type !== 'request',
      }"
    >
      <icon-lucide-list-end class="svg-icons !h-8 !w-8" />
    </div>
    <CollectionsAdd
      :show="showModalAdd"
      :loading-state="modalLoadingState"
      @submit="addNewRootCollection"
      @hide-modal="displayModalAdd(false)"
    />
    <CollectionsAddRequest
      :show="showModalAddRequest"
      :loading-state="modalLoadingState"
      :request-type="requestTypeToAdd"
      @add-request="onAddRequest"
      @hide-modal="displayModalAddRequest(false)"
    />
    <CollectionsAddFolder
      :show="showModalAddFolder"
      :loading-state="modalLoadingState"
      @add-folder="onAddFolder"
      @hide-modal="displayModalAddFolder(false)"
    />
    <CollectionsEdit
      :show="showModalEditCollection"
      :editing-collection-name="editingCollectionName ?? ''"
      :loading-state="modalLoadingState"
      @hide-modal="displayModalEditCollection(false)"
      @submit="updateEditingCollection"
    />
    <CollectionsEditFolder
      :show="showModalEditFolder"
      :editing-folder-name="editingFolderName ?? ''"
      :loading-state="modalLoadingState"
      @submit="updateEditingFolder"
      @hide-modal="displayModalEditFolder(false)"
    />
    <CollectionsEditRequest
      v-model="editingRequestName"
      :show="showModalEditRequest"
      :request-context="editingRequest"
      :loading-state="modalLoadingState"
      @submit="updateEditingRequest"
      @hide-modal="displayModalEditRequest(false)"
    />
    <CollectionsEditResponse
      v-model="editingResponseName"
      :show="showModalEditResponse"
      :request-context="editingRequest"
      :loading-state="modalLoadingState"
      @submit="updateEditingResponse"
      @hide-modal="displayModalEditResponse(false)"
    />
    <HoppSmartModal
      v-if="showAddExampleModal"
      dialog
      :title="t('action.add_example')"
      @close="displayModalAddExample(false)"
    >
      <template #body>
        <div class="flex gap-1">
          <HoppSmartInput
            v-model="editingResponseName"
            class="flex-grow"
            placeholder=" "
            :label="t('action.label')"
            input-styles="floating-input !border-0"
            styles="border border-divider rounded"
            @submit="onAddExample"
          />
        </div>
      </template>
      <template #footer>
        <span class="flex space-x-2">
          <HoppButtonPrimary
            :label="t('action.add')"
            :loading="modalLoadingState"
            outline
            @click="onAddExample"
          />
          <HoppButtonSecondary
            :label="t('action.cancel')"
            outline
            filled
            @click="displayModalAddExample(false)"
          />
        </span>
      </template>
    </HoppSmartModal>
    <CollectionsExportFormatModal
      :show="showExportModal"
      :loading="exportLoading"
      @close="closeExportModal"
      @export-hoppscotch="onExportHopp"
      @export-openapi="onExportOpenAPI"
    />
    <HoppSmartConfirmModal
      :show="showConfirmModal"
      :title="confirmModalTitle"
      :loading-state="modalLoadingState"
      @hide-modal="showConfirmModal = false"
      @resolve="resolveConfirmModal"
    />

    <CollectionsImportExport
      v-if="showModalImportExport"
      :collections-type="collectionsType"
      @hide-modal="displayModalImportExport(false)"
    />

    <TeamsAdd
      :show="showTeamModalAdd"
      @hide-modal="displayTeamModalAdd(false)"
    />
    <CollectionsProperties
      v-model="collectionPropertiesModalActiveTab"
      :show="showModalEditProperties"
      :editing-properties="editingProperties"
      :show-details="
        collectionsType.type === 'team-collections' && hasTeamWriteAccess
      "
      :has-team-write-access="
        hasTeamWriteAccess || collectionsType.type === 'my-collections'
      "
      source="REST"
      @hide-modal="displayModalEditProperties(false)"
      @set-collection-properties="setCollectionProperties"
    />
    <CollectionsDocumentation
      v-if="showModalDocumentation"
      :show="showModalDocumentation"
      :path-or-i-d="editingCollectionPath"
      :collection="editingCollection"
      :collection-i-d="editingCollectionID ?? undefined"
      :folder-path="editingFolderPath"
      :request-index="editingRequestIndex"
      :request-i-d="editingRequestID"
      :request="editingRequest"
      :is-team-collection="editingCollectionIsTeam"
      :team-i-d="
        collectionsType.type === 'team-collections'
          ? collectionsType.selectedTeam?.teamID
          : undefined
      "
      :has-team-write-access="
        hasTeamWriteAccess || collectionsType.type === 'my-collections'
      "
      @hide-modal="displayModalDocumentation(false)"
    />

    <!-- `selectedCollectionID` is guaranteed to be a string when `showCollectionsRunnerModal` is `true` -->
    <HttpTestRunnerModal
      v-if="showCollectionsRunnerModal && collectionRunnerData"
      :collection-runner-data="collectionRunnerData"
      @hide-modal="showCollectionsRunnerModal = false"
    />

    <MockServerConfigureMockServerModal />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "@composables/i18n"
import { useToast } from "@composables/toast"
import {
  generateUniqueRefId,
  getDefaultRESTRequest,
  HoppCollection,
  HoppGQLRequest,
  HoppGQLRequestResponse,
  HoppRESTAuth,
  HoppRESTHeaders,
  HoppRESTRequest,
  HoppRESTRequestResponse,
  isGQLRequest,
  makeCollection,
  makeHoppGQLResponseOriginalRequest,
  makeHoppRESTResponseOriginalRequest,
} from "@hoppscotch/data"
import { getDefaultGQLRequest } from "~/helpers/graphql/default"
import { parse as parseGQLDocument } from "graphql"
import type { OperationDefinitionNode } from "graphql"
import { useService } from "dioc/vue"
import { stripJsonSerializedModulePrefix } from "@hoppscotch/js-sandbox/scripting"

import * as TE from "fp-ts/TaskEither"
import * as E from "fp-ts/Either"
import { pipe } from "fp-ts/function"
import * as A from "fp-ts/Array"
import * as O from "fp-ts/Option"
import { flow } from "fp-ts/function"

import yaml from "js-yaml"
import { cloneDeep, debounce, isEqual } from "lodash-es"
import { PropType, computed, nextTick, onMounted, ref, watch } from "vue"
import { useReadonlyStream } from "~/composables/stream"
import { defineActionHandler, invokeAction } from "~/helpers/actions"
import { GQLError, runMutation } from "~/helpers/backend/GQLClient"
import { UpdateRequestDocument } from "~/helpers/backend/graphql"
import {
  CollectionDataProps,
  getTeamCollectionObject,
} from "~/helpers/backend/helpers"
import { handleTokenValidation } from "~/helpers/handleTokenValidation"
import {
  createChildCollection,
  createNewRootCollection,
  deleteCollection,
  duplicateTeamCollection,
  moveRESTTeamCollection,
  sortTeamCollections,
  updateOrderRESTTeamCollection,
  updateTeamCollection,
} from "~/helpers/backend/mutations/TeamCollection"
import {
  createRequestInCollection,
  deleteTeamRequest,
  moveRESTTeamRequest,
  updateOrderRESTTeamRequest,
  updateTeamRequest,
} from "~/helpers/backend/mutations/TeamRequest"
import {
  getFoldersByPath,
  resetTeamRequestsContext,
  resolveSaveContextOnCollectionReorder,
  updateInheritedPropertiesForAffectedRequests,
  updateSaveContextForAffectedRequests,
} from "~/helpers/collection/collection"
import {
  getRequestsByPath,
  resolveSaveContextOnRequestReorder,
} from "~/helpers/collection/request"
import { TeamCollection } from "~/helpers/teams/TeamCollection"
import { stripRefIdReplacer } from "~/helpers/import-export/export"
import { hoppCollectionToOpenAPI } from "~/helpers/import-export/export/openapi"
import TeamEnvironmentAdapter from "~/helpers/teams/TeamEnvironmentAdapter"
import { TeamSearchService } from "~/helpers/teams/TeamsSearch.service"
import { HoppTabDocument } from "~/helpers/tab/document"
import { HoppInheritedProperty } from "~/helpers/types/HoppInheritedProperties"
import { Picked } from "~/helpers/types/HoppPicked"
import {
  addRESTCollection,
  addRESTFolder,
  cascadeParentCollectionForProperties,
  countRequestIdentityMatches,
  duplicateRESTCollection,
  editRESTCollection,
  editRESTFolder,
  editRESTRequest,
  findRequestIndexByIdentity,
  getRequestIdentity,
  moveRESTFolder,
  moveRESTRequest,
  navigateToFolderWithIndexPath,
  removeRESTCollection,
  removeRESTFolder,
  removeRESTRequest,
  restCollectionStore,
  restCollections$,
  saveRESTRequestAs,
  updateRESTCollectionOrder,
  updateRESTRequestOrder,
  sortRESTCollection,
  sortRESTFolder,
} from "~/newstore/collections"

import { useLocalState } from "~/newstore/localstate"
import { currentReorderingStatus$ } from "~/newstore/reordering"
import { platform } from "~/platform"
import { PersistedOAuthConfig } from "~/services/oauth/oauth.service"
import { PersistenceService } from "~/services/persistence"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import { TeamWorkspace, WorkspaceService } from "~/services/workspace.service"
import { RESTOptionTabs } from "../http/RequestOptions.vue"
import { Collection as NodeCollection } from "./MyCollections.vue"
import { EditingProperties } from "./Properties.vue"
import { CollectionRunnerData } from "../http/test/RunnerModal.vue"
import { HoppCollectionVariable } from "@hoppscotch/data"
import { SecretEnvironmentService } from "~/services/secret-environment.service"
import { CurrentValueService } from "~/services/current-environment-value.service"
import { TeamCollectionsService } from "~/services/team-collection.service"
import { SortOptions } from "~/helpers/backend/graphql"
import { CurrentSortValuesService } from "~/services/current-sort.service"
import {
  flushLocalStoresForCollectionTree,
  flushLocalStoresForTeamCollectionTree,
  stripCollectionTreeForStore,
  stripClientLocalValuesForWire,
} from "~/helpers/clientLocalVariables"

const t = useI18n()
const toast = useToast()
const tabs = useService(WorkspaceTabsService)

const props = defineProps({
  saveRequest: {
    type: Boolean,
    default: false,
    required: false,
  },
  picked: {
    type: Object as PropType<Picked | null>,
    default: null,
    required: false,
  },
})

const emit = defineEmits<{
  (event: "select", payload: Picked | null): void
  (event: "update-team", team: TeamWorkspace): void
  (event: "update-collection-type", type: CollectionType["type"]): void
}>()

type CollectionType =
  | {
      type: "team-collections"
      selectedTeam: TeamWorkspace
    }
  | { type: "my-collections"; selectedTeam: undefined }

const collectionsType = ref<CollectionType>({
  type: "my-collections",
  selectedTeam: undefined,
})

// Collection Data
const editingCollection = ref<HoppCollection | TeamCollection | null>(null)
const editingCollectionIsTeam = ref<boolean>(false)
const editingCollectionName = ref<string | null>(null)
const editingCollectionIndex = ref<number | null>(null)
const editingCollectionRefID = ref<string | undefined>(undefined)
const editingCollectionIdentityCount = ref(0)
const editingCollectionID = ref<string | null>(null)
const editingCollectionPath = ref<string | null>(null)

const editingFolder = ref<HoppCollection | TeamCollection | null>(null)
const editingFolderName = ref<string | null>(null)
const editingFolderPath = ref<string | null>(null)
const requestTypeToAdd = ref<"rest" | "gql">("rest")

const editingRequest = ref<HoppRESTRequest | HoppGQLRequest | null>(null)
const editingRequestName = ref("")
const editingResponseName = ref("")
const editingResponseOldName = ref("")
const editingRequestIndex = ref<number | null>(null)
const editingRequestID = ref<string | null>(null)
const editingRequestRefID = ref<string | undefined>(undefined)
const editingRequestIdentityCount = ref(0)

const editingResponseID = ref<string | null>(null)
const showAddExampleModal = ref(false)
// The queued collection is held here so async export work can read it after
// the modal closes.
const showExportModal = ref(false)
const exportTargetCollection = ref<HoppCollection | TeamCollection | null>(null)

const editingProperties = ref<EditingProperties>({
  collection: null,
  isRootCollection: false,
  path: "",
  inheritedProperties: undefined,
})

const confirmModalTitle = ref<string | null>(null)

const filterTexts = ref("")

const currentUser = useReadonlyStream(
  platform.auth.getCurrentUserStream(),
  platform.auth.getCurrentUser()
)

const myCollections = useReadonlyStream(restCollections$, [], "deep")

const setRequestTabResponses = (
  tabRef: { value: { document: HoppTabDocument } },
  responses: HoppRESTRequest["responses"] | HoppGQLRequest["responses"]
) => {
  const doc = tabRef.value.document
  if (doc.type === "request") {
    doc.request.responses = responses as HoppRESTRequest["responses"]
  } else if (doc.type === "gql-request") {
    doc.request.responses = responses as HoppGQLRequest["responses"]
  }
}

// Dragging
const draggingToRoot = ref(false)
const collectionMoveLoading = ref<string[]>([])
const requestMoveLoading = ref<string[]>([])

//collection variables current value and secret value
const secretEnvironmentService = useService(SecretEnvironmentService)
const currentEnvironmentValueService = useService(CurrentValueService)

// Sorting service to get and set sort options for collections and folders
const currentSortValuesService = useService(CurrentSortValuesService)

// TeamList-Adapter
const workspaceService = useService(WorkspaceService)
const teamListAdapter = workspaceService.acquireTeamListAdapter(null)
const REMEMBERED_TEAM_ID = useLocalState("REMEMBERED_TEAM_ID")

// Team Collection Service
const teamCollectionService = useService(TeamCollectionsService)
const teamCollections = teamCollectionService.collections

const teamEnvironmentAdapter = new TeamEnvironmentAdapter(undefined)

const {
  cascadeParentCollectionForPropertiesForSearchResults,
  searchTeams,
  teamsSearchResults,
  teamsSearchResultsLoading,
  expandCollection,
  expandingCollections,
} = useService(TeamSearchService)

watch(teamsSearchResults, (newSearchResults) => {
  if (newSearchResults.length === 1 && filterTexts.value.length > 0) {
    expandCollection(newSearchResults[0].id)
  }
})

const debouncedSearch = debounce(searchTeams, 400)

const collectionsBeingLoadedFromSearch = computed(() => {
  const collections = []

  if (teamsSearchResultsLoading.value) {
    collections.push("root")
  }

  collections.push(...expandingCollections.value)

  return collections
})

watch(
  filterTexts,
  (newFilterText) => {
    if (collectionsType.value.type === "team-collections") {
      const selectedTeamID = collectionsType.value.selectedTeam?.teamID

      selectedTeamID &&
        debouncedSearch(newFilterText, selectedTeamID)?.catch(() => {})
    }
  },
  {
    immediate: true,
  }
)
const persistenceService = useService(PersistenceService)

const collectionPropertiesModalActiveTab = ref<RESTOptionTabs>("headers")

onMounted(async () => {
  const localOAuthTempConfig =
    await persistenceService.getLocalConfig("oauth_temp_config")

  if (!localOAuthTempConfig) {
    return
  }

  const { context, source, token, refresh_token }: PersistedOAuthConfig =
    JSON.parse(localOAuthTempConfig)

  if (source === "GraphQL") {
    return
  }

  if (context?.type === "collection-properties") {
    // load the unsaved editing properties
    const unsavedCollectionPropertiesString =
      await persistenceService.getLocalConfig("unsaved_collection_properties")

    if (unsavedCollectionPropertiesString) {
      const unsavedCollectionProperties: EditingProperties = JSON.parse(
        unsavedCollectionPropertiesString
      )

      const auth = unsavedCollectionProperties.collection?.auth

      if (auth?.authType === "oauth-2") {
        const grantTypeInfo = auth.grantTypeInfo

        grantTypeInfo && (grantTypeInfo.token = token ?? "")

        if (refresh_token && grantTypeInfo.grantType === "AUTHORIZATION_CODE") {
          grantTypeInfo.refreshToken = refresh_token
        }
      }

      editingProperties.value = unsavedCollectionProperties
    }

    await persistenceService.removeLocalConfig("oauth_temp_config")
    collectionPropertiesModalActiveTab.value = "authorization"
    showModalEditProperties.value = true
  }
})

const switchToMyCollections = () => {
  collectionsType.value.type = "my-collections"
  collectionsType.value.selectedTeam = undefined
}

/**
 * right now, for search results, we rely on collection click + isOpen to expand the collection
 */
const handleCollectionClick = (payload: {
  collectionID: string
  isOpen: boolean
}) => {
  if (
    filterTexts.value.length > 0 &&
    teamsSearchResults.value.length &&
    payload.isOpen
  ) {
    expandCollection(payload.collectionID)
    return
  }
}

const expandTeamCollection = (collectionID: string) => {
  if (filterTexts.value.length > 0 && teamsSearchResults.value) {
    return
  }

  teamCollectionService.expandCollection(collectionID)
}

const updateSelectedTeam = (team: TeamWorkspace) => {
  if (team) {
    collectionsType.value.type = "team-collections"
    collectionsType.value.selectedTeam = team
    REMEMBERED_TEAM_ID.value = team.teamID
    emit("update-team", team)
    emit("update-collection-type", "team-collections")
  }
}

const workspace = workspaceService.currentWorkspace

// Used to switch collection type and team when user switch workspace in the global workspace switcher
watch(
  workspace,
  (newWorkspace) => {
    if (newWorkspace.type === "personal") {
      switchToMyCollections()
    } else if (newWorkspace.type === "team") {
      updateSelectedTeam(newWorkspace)

      teamEnvironmentAdapter.changeTeamID(newWorkspace.teamID)
    }
  },
  {
    immediate: true,
  }
)

// Switch to my-collections and reset the team collection when user logout
watch(
  () => currentUser.value,
  (user) => {
    if (!user) {
      switchToMyCollections()
    }
  }
)

const currentReorderingStatus = useReadonlyStream(currentReorderingStatus$, {
  type: "collection",
  id: "",
  parentID: "",
})

const hasTeamWriteAccess = computed(() => {
  if (collectionsType.value.type !== "team-collections") {
    return false
  }

  const role = collectionsType.value.selectedTeam?.role
  return role === "OWNER" || role === "EDITOR"
})

const filteredCollections = computed(() => {
  const collections =
    collectionsType.value.type === "my-collections" ? myCollections.value : []

  if (filterTexts.value === "") return collections

  if (collectionsType.value.type === "team-collections") return []

  const filterText = filterTexts.value.toLowerCase()
  const filteredCollections = []

  const isMatch = (text: string) => text.toLowerCase().includes(filterText)

  const isRequestMatch = (request: HoppRESTRequest | HoppGQLRequest) =>
    isMatch(request.name) ||
    (!isGQLRequest(request) && isMatch(request.endpoint)) ||
    (isGQLRequest(request) && isMatch(request.url))

  for (const collection of collections) {
    const filteredRequests = []
    const filteredFolders = []
    for (const request of collection.requests) {
      if (isRequestMatch(request)) filteredRequests.push(request)
    }
    for (const folder of collection.folders) {
      if (isMatch(folder.name)) filteredFolders.push(folder)
      const filteredFolderRequests = []
      for (const request of folder.requests) {
        if (isRequestMatch(request)) filteredFolderRequests.push(request)
      }
      if (filteredFolderRequests.length > 0) {
        const filteredFolder = Object.assign({}, folder)
        filteredFolder.requests = filteredFolderRequests
        filteredFolders.push(filteredFolder)
      }
    }

    if (
      filteredRequests.length + filteredFolders.length > 0 ||
      isMatch(collection.name)
    ) {
      const filteredCollection = Object.assign({}, collection)
      filteredCollection.requests = filteredRequests
      filteredCollection.folders = filteredFolders
      filteredCollections.push(filteredCollection)
    }
  }

  return filteredCollections
})

const isSelected = ({
  collectionIndex,
  folderPath,
  requestIndex,
  collectionRefID,
  collectionID,
  folderID,
  requestID,
}: {
  collectionIndex?: number | undefined
  folderPath?: string | undefined
  requestIndex?: number | undefined
  collectionRefID?: string | undefined
  collectionID?: string | undefined
  folderID?: string | undefined
  requestID?: string | undefined
}) => {
  if (collectionIndex !== undefined) {
    if (
      props.picked?.pickedType === "my-collection" &&
      props.picked.collectionRefID
    ) {
      return (
        collectionRefID !== undefined &&
        props.picked.collectionRefID === collectionRefID
      )
    }
    return (
      props.picked &&
      props.picked.pickedType === "my-collection" &&
      props.picked.collectionIndex === collectionIndex
    )
  } else if (requestIndex !== undefined && folderPath !== undefined) {
    return (
      props.picked &&
      props.picked.pickedType === "my-request" &&
      props.picked.folderPath === folderPath &&
      props.picked.requestIndex === requestIndex
    )
  } else if (folderPath !== undefined) {
    return (
      props.picked &&
      props.picked.pickedType === "my-folder" &&
      props.picked.folderPath === folderPath
    )
  } else if (collectionID !== undefined) {
    return (
      props.picked &&
      props.picked.pickedType === "teams-collection" &&
      props.picked.collectionID === collectionID
    )
  } else if (requestID !== undefined) {
    return (
      props.picked &&
      props.picked.pickedType === "teams-request" &&
      props.picked.requestID === requestID
    )
  } else if (folderID !== undefined) {
    return (
      props.picked &&
      props.picked.pickedType === "teams-folder" &&
      props.picked.folderID === folderID
    )
  }
}

const modalLoadingState = ref(false)
const exportLoading = ref(false)
const duplicateRequestLoading = ref(false)
const duplicateCollectionLoading = ref(false)

const showModalAdd = ref(false)
const showModalAddRequest = ref(false)
const showModalAddFolder = ref(false)
const showModalEditCollection = ref(false)
const showModalEditFolder = ref(false)
const showModalEditRequest = ref(false)
const showModalEditResponse = ref(false)
const showModalImportExport = ref(false)
const showModalEditProperties = ref(false)
const showModalDocumentation = ref(false)
const showConfirmModal = ref(false)
const showTeamModalAdd = ref(false)

const showCollectionsRunnerModal = ref(false)
const collectionRunnerData = ref<CollectionRunnerData | null>(null)

const displayModalAdd = (show: boolean) => {
  showModalAdd.value = show

  if (!show) resetSelectedData()
}

const displayModalAddRequest = (show: boolean) => {
  showModalAddRequest.value = show

  if (!show) resetSelectedData()
}

const displayModalAddFolder = (show: boolean) => {
  showModalAddFolder.value = show

  if (!show) resetSelectedData()
}

const displayModalEditCollection = (show: boolean) => {
  showModalEditCollection.value = show

  if (!show) resetSelectedData()
}

const displayModalEditFolder = (show: boolean) => {
  showModalEditFolder.value = show

  if (!show) resetSelectedData()
}

const displayModalEditRequest = (show: boolean) => {
  showModalEditRequest.value = show

  if (!show) resetSelectedData()
}

const displayModalEditResponse = (show: boolean) => {
  showModalEditResponse.value = show

  if (!show) resetSelectedData()
}

const displayModalImportExport = async (
  show: boolean,
  collectionType?: string
) => {
  if (collectionType === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
  }
  showModalImportExport.value = show

  if (!show) resetSelectedData()
}

const displayModalEditProperties = (show: boolean) => {
  showModalEditProperties.value = show

  if (!show) resetSelectedData()
}

const displayConfirmModal = (show: boolean) => {
  showConfirmModal.value = show

  if (!show) resetSelectedData()
}

const displayTeamModalAdd = (show: boolean) => {
  showTeamModalAdd.value = show

  teamListAdapter.fetchList()
}

const displayModalDocumentation = (show: boolean) => {
  showModalDocumentation.value = show

  if (!show) resetSelectedData()
}

const displayModalAddExample = (show: boolean) => {
  showAddExampleModal.value = show

  if (!show) resetSelectedData()
}

let exportGeneration = 0

const closeExportModal = () => {
  // Bump so any in-flight export's `finally` no-ops instead of closing a
  // freshly-opened modal after this dismissal.
  exportGeneration++
  showExportModal.value = false
  exportTargetCollection.value = null
  exportLoading.value = false
}

const onExportHopp = async () => {
  const collection = exportTargetCollection.value
  if (!collection) return
  // `doExportHoppCollection` sets `exportLoading = true` on entry; the reset
  // is owned here via the generation-guarded `closeExportModal()` so a stale
  // in-flight export cannot re-enable buttons on a freshly-opened modal.
  // Same `exportGeneration` pattern as `doExportOpenAPI`.
  const thisGeneration = ++exportGeneration
  try {
    await doExportHoppCollection(collection)
  } finally {
    if (thisGeneration === exportGeneration) closeExportModal()
  }
}

const onExportOpenAPI = (format: "json" | "yaml") => {
  // Modal stays open through the export to keep the loading state visible;
  // doExportOpenAPI closes it when finished.
  doExportOpenAPI(format)
}

const addNewRootCollection = async (name: string) => {
  if (collectionsType.value.type === "my-collections") {
    modalLoadingState.value = true
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) {
      modalLoadingState.value = false
      return
    }
    addRESTCollection(
      makeCollection({
        name,
        folders: [],
        requests: [],
        headers: [],
        auth: {
          authType: "none",
          authActive: true,
        },
        variables: [],
        description: "",
        preRequestScript: "",
        testScript: "",
      })
    )

    platform.analytics?.logEvent({
      type: "HOPP_CREATE_COLLECTION",
      platform: "rest",
      workspaceType: "personal",
      isRootCollection: true,
    })

    modalLoadingState.value = false
    displayModalAdd(false)
  } else if (hasTeamWriteAccess.value) {
    if (!collectionsType.value.selectedTeam) return
    modalLoadingState.value = true

    platform.analytics?.logEvent({
      type: "HOPP_CREATE_COLLECTION",
      platform: "rest",
      workspaceType: "team",
      isRootCollection: true,
    })

    pipe(
      createNewRootCollection(name, collectionsType.value.selectedTeam.teamID),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("collection.created"))
          displayModalAdd(false)
        }
      )
    )()
  }
}

const addRequest = (payload: {
  path: string
  folder: HoppCollection | TeamCollection
}) => {
  const { path, folder } = payload
  editingFolder.value = folder
  editingFolderPath.value = path
  requestTypeToAdd.value = "rest"
  displayModalAddRequest(true)
}

const addGqlRequest = (payload: {
  path: string
  folder: HoppCollection | TeamCollection
}) => {
  const { path, folder } = payload
  editingFolder.value = folder
  editingFolderPath.value = path
  requestTypeToAdd.value = "gql"
  displayModalAddRequest(true)
}

const onAddRequest = async (requestName: string) => {
  const isGqlRequest = requestTypeToAdd.value === "gql"

  const newRequest = isGqlRequest
    ? { ...getDefaultGQLRequest(), name: requestName }
    : { ...getDefaultRESTRequest(), name: requestName }

  const path = editingFolderPath.value
  if (!path) return
  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return

    const insertionIndex = saveRESTRequestAs(path, newRequest)

    if (isGqlRequest) {
      tabs.createNewTab({
        type: "gql-request",
        request: newRequest as HoppGQLRequest,
        isDirty: false,
        cursorPosition: 0,
        saveContext: {
          originLocation: "user-collection",
          folderPath: path,
          requestIndex: insertionIndex,
          requestRefID: (newRequest as HoppGQLRequest)._ref_id,
        },
        inheritedProperties: cascadeParentCollectionForProperties(path, "rest"),
      })
    } else {
      tabs.createNewTab({
        type: "request",
        request: newRequest as HoppRESTRequest,
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: path,
          requestIndex: insertionIndex,
          requestRefID: (newRequest as HoppRESTRequest)._ref_id,
        },
        inheritedProperties: cascadeParentCollectionForProperties(path, "rest"),
      })
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      workspaceType: "personal",
      createdNow: true,
      platform: isGqlRequest ? "gql" : "rest",
    })

    displayModalAddRequest(false)
  } else if (hasTeamWriteAccess.value) {
    const folder = editingFolder.value

    if (!folder || !collectionsType.value.selectedTeam) return
    if (!folder.id) return

    modalLoadingState.value = true

    const data = {
      request: JSON.stringify(newRequest),
      teamID: collectionsType.value.selectedTeam.teamID,
      title: requestName,
    }

    platform.analytics?.logEvent({
      type: "HOPP_SAVE_REQUEST",
      workspaceType: "team",
      platform: isGqlRequest ? "gql" : "rest",
      createdNow: true,
    })

    pipe(
      createRequestInCollection(folder.id, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        (result) => {
          const { createRequestInCollection } = result

          if (isGqlRequest) {
            tabs.createNewTab({
              type: "gql-request",
              request: newRequest as HoppGQLRequest,
              isDirty: false,
              cursorPosition: 0,
              saveContext: {
                originLocation: "team-collection",
                requestID: createRequestInCollection.id,
                collectionID: path,
                teamID: createRequestInCollection.collection.team.id,
                requestRefID: (newRequest as HoppGQLRequest)._ref_id,
              },
              inheritedProperties:
                teamCollectionService.cascadeParentCollectionForProperties(
                  path
                ),
            })
          } else {
            tabs.createNewTab({
              type: "request",
              request: newRequest as HoppRESTRequest,
              isDirty: false,
              saveContext: {
                originLocation: "team-collection",
                requestID: createRequestInCollection.id,
                collectionID: path,
                teamID: createRequestInCollection.collection.team.id,
                requestRefID: (newRequest as HoppRESTRequest)._ref_id,
              },
              inheritedProperties:
                teamCollectionService.cascadeParentCollectionForProperties(
                  path
                ),
            })
          }

          modalLoadingState.value = false
          displayModalAddRequest(false)
        }
      )
    )()
  }
}

const addFolder = (payload: {
  path: string
  folder: HoppCollection | TeamCollection
}) => {
  if (
    collectionsType.value.type === "team-collections" &&
    !hasTeamWriteAccess.value
  ) {
    return
  }

  const { path, folder } = payload
  editingFolder.value = folder
  editingFolderPath.value = path
  displayModalAddFolder(true)
}

const onAddFolder = async (folderName: string) => {
  const path = editingFolderPath.value

  if (collectionsType.value.type === "my-collections") {
    if (!path) return
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    addRESTFolder(folderName, path)

    platform.analytics?.logEvent({
      type: "HOPP_CREATE_COLLECTION",
      workspaceType: "personal",
      isRootCollection: false,
      platform: "rest",
    })

    displayModalAddFolder(false)
  } else if (hasTeamWriteAccess.value) {
    const folder = editingFolder.value
    if (!folder || !folder.id) return

    modalLoadingState.value = true

    platform.analytics?.logEvent({
      type: "HOPP_CREATE_COLLECTION",
      workspaceType: "personal",
      isRootCollection: false,
      platform: "rest",
    })

    pipe(
      createChildCollection(folderName, folder.id),
      TE.match(
        (err: GQLError<string>) => {
          if (err.error === "team_coll/short_title") {
            toast.error(t("folder.name_length_insufficient"))
          } else {
            toast.error(`${getErrorMessage(err)}`)
          }
          modalLoadingState.value = false
        },
        () => {
          toast.success(t("folder.created"))
          modalLoadingState.value = false
          displayModalAddFolder(false)
        }
      )
    )()
  }
}

const editCollection = (payload: {
  collectionIndex: string
  collection: HoppCollection | TeamCollection
}) => {
  const { collectionIndex, collection } = payload
  editingCollection.value = collection
  if (collectionsType.value.type === "my-collections") {
    const parsedCollectionIndex = parseInt(collectionIndex)
    editingCollectionIndex.value = parsedCollectionIndex
    const identity = getRequestIdentity(
      navigateToFolderWithIndexPath(restCollectionStore.value.state, [
        parsedCollectionIndex,
      ])
    )
    editingCollectionRefID.value = identity
    editingCollectionIdentityCount.value = identity
      ? countRequestIdentityMatches(myCollections.value, identity)
      : 0
    editingCollectionName.value = (collection as HoppCollection).name
  } else {
    editingCollectionName.value = (collection as TeamCollection).title
  }

  displayModalEditCollection(true)
}

const updateEditingCollection = async (newName: string) => {
  if (!editingCollection.value) return

  if (!newName) {
    toast.error(t("collection.invalid_name"))
    return
  }

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    const resolvedCollectionIndex = resolveEditingCollectionIndex()
    if (resolvedCollectionIndex === -1) {
      if (editingCollectionRefID.value) {
        toast.error(t("error.request_changed_in_another_tab"))
        displayModalEditCollection(false)
      }
      return
    }
    const collectionIndex = resolvedCollectionIndex

    const collectionUpdated = {
      ...editingCollection.value,
      name: newName,
    }

    editRESTCollection(
      collectionIndex,
      collectionUpdated as NodeCollection["data"]["data"]
    )
    displayModalEditCollection(false)
  } else if (hasTeamWriteAccess.value) {
    if (!editingCollection.value.id) return
    modalLoadingState.value = true

    pipe(
      updateTeamCollection(editingCollection.value.id, undefined, newName),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("collection.renamed"))
          displayModalEditCollection(false)
        }
      )
    )()
  }
}

const createMockServer = (payload: {
  collectionIndex: string
  collection: HoppCollection
}) => {
  // Import the mock server store dynamically to avoid circular dependencies
  import("~/newstore/mockServers").then(({ showCreateMockServerModal$ }) => {
    let collectionID = payload.collection.id ?? payload.collection._ref_id

    // If this is a child collection (folder), we need to get the root collection ID
    if (payload.collectionIndex.includes("/")) {
      // Extract the root collection index from the path (e.g., "0/1/2" -> "0")
      const rootIndex = payload.collectionIndex.split("/")[0]
      const rootCollection = myCollections.value[parseInt(rootIndex)]
      if (rootCollection) {
        collectionID = rootCollection.id ?? rootCollection._ref_id
      }
    }

    showCreateMockServerModal$.next({
      show: true,
      collectionID: collectionID,
      collectionName: payload.collection.name,
    })
  })
}

const createTeamMockServer = (payload: {
  collectionID: string
  collection: TeamCollection
}) => {
  // Import the mock server store dynamically to avoid circular dependencies
  import("~/newstore/mockServers").then(({ showCreateMockServerModal$ }) => {
    showCreateMockServerModal$.next({
      show: true,
      collectionID: payload.collectionID,
      collectionName: payload.collection.title,
    })
  })
}

const editFolder = (payload: {
  folderPath: string | undefined
  folder: HoppCollection | TeamCollection
}) => {
  const { folderPath, folder } = payload
  editingFolder.value = folder
  if (collectionsType.value.type === "my-collections" && folderPath) {
    editingFolderPath.value = folderPath
    editingFolderName.value = (folder as HoppCollection).name
  } else {
    editingFolderName.value = (folder as TeamCollection).title
  }
  displayModalEditFolder(true)
}

const updateEditingFolder = async (newName: string) => {
  if (!editingFolder.value) return

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    if (!editingFolderPath.value) return

    editRESTFolder(editingFolderPath.value, {
      ...(editingFolder.value as HoppCollection),
      name: newName,
    })
    displayModalEditFolder(false)
  } else if (hasTeamWriteAccess.value) {
    if (!editingFolder.value.id) return
    modalLoadingState.value = true

    /* renameCollection can be used to rename both collections and folders
     since folder is treated as collection in the BE. */
    pipe(
      updateTeamCollection(editingFolder.value.id, undefined, newName),
      TE.match(
        (err: GQLError<string>) => {
          if (err.error === "team_coll/short_title") {
            toast.error(t("folder.name_length_insufficient"))
          } else {
            toast.error(`${getErrorMessage(err)}`)
          }
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("folder.renamed"))
          displayModalEditFolder(false)
        }
      )
    )()
  }
}

const duplicateCollection = async ({
  pathOrID,
  collectionSyncID,
}: {
  pathOrID: string
  collectionSyncID?: string
}) => {
  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    duplicateRESTCollection(pathOrID, collectionSyncID)
  } else if (hasTeamWriteAccess.value) {
    duplicateCollectionLoading.value = true

    await pipe(
      duplicateTeamCollection(pathOrID),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          duplicateCollectionLoading.value = false
        },
        () => {
          toast.success(t("collection.duplicated"))
          duplicateCollectionLoading.value = false
        }
      )
    )()
  }
}

const captureEditingRequestIdentity = (
  folderPath: string,
  requestIndex: string
) => {
  const folderRequests = navigateToFolderWithIndexPath(
    restCollectionStore.value.state,
    folderPath.split("/").map((i) => parseInt(i))
  )?.requests
  const capturedRequest = folderRequests?.[parseInt(requestIndex)]
  let identity = getRequestIdentity(capturedRequest)
  if (!identity && capturedRequest) {
    const newId = generateUniqueRefId("req")
    editRESTRequest(folderPath, parseInt(requestIndex), {
      ...capturedRequest,
      _ref_id: newId,
    })
    identity = newId
  }
  editingRequestRefID.value = identity
  editingRequestIdentityCount.value = identity
    ? countRequestIdentityMatches(folderRequests ?? [], identity)
    : 0
  return capturedRequest
}

const resolveEditingRequestIndex = (
  folderPath: string,
  requestIndex: number
) => {
  const folderRequests = navigateToFolderWithIndexPath(
    restCollectionStore.value.state,
    folderPath.split("/").map((i) => parseInt(i))
  )?.requests
  if (!folderRequests) return -1
  return findRequestIndexByIdentity(
    folderRequests,
    editingRequestRefID.value,
    requestIndex,
    editingRequestIdentityCount.value
  )
}

const editRequest = (payload: {
  folderPath: string | undefined
  requestIndex: string
  request: HoppRESTRequest | HoppGQLRequest
}) => {
  const { folderPath, requestIndex, request } = payload
  editingRequest.value = request
  editingRequestName.value = request.name ?? ""
  if (collectionsType.value.type === "my-collections" && folderPath) {
    editingFolderPath.value = folderPath
    editingRequestIndex.value = parseInt(requestIndex)
    captureEditingRequestIdentity(folderPath, requestIndex)
  } else {
    editingRequestRefID.value = undefined
    editingRequestIdentityCount.value = 0
    editingRequestID.value = requestIndex
  }
  displayModalEditRequest(true)
}

const updateEditingRequest = async (newName: string) => {
  const request = editingRequest.value
  if (!request) return

  let requestUpdated = {
    ...request,
    name: newName || request.name,
  }
  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return

    const folderPath = editingFolderPath.value
    let requestIndex = editingRequestIndex.value

    if (folderPath === null || requestIndex === null) return

    const resolvedIndex = resolveEditingRequestIndex(folderPath, requestIndex)

    if (resolvedIndex === -1) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      displayModalEditRequest(false)
      editingRequestRefID.value = undefined
      editingRequestIdentityCount.value = 0
      return
    }

    requestIndex = resolvedIndex

    const currentRequest = navigateToFolderWithIndexPath(
      restCollectionStore.value.state,
      folderPath.split("/").map((segment) => parseInt(segment, 10))
    )?.requests?.[requestIndex]

    if (!currentRequest) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      displayModalEditRequest(false)
      editingRequestRefID.value = undefined
      editingRequestIdentityCount.value = 0
      return
    }

    requestUpdated = {
      ...currentRequest,
      name: newName || currentRequest.name,
    }

    if (editingRequestRefID.value) {
      requestUpdated._ref_id = editingRequestRefID.value
    }

    const possibleActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex,
      folderPath,
    })

    editRESTRequest(folderPath, requestIndex, requestUpdated)

    if (
      possibleActiveTab &&
      (possibleActiveTab.value.document.type === "request" ||
        possibleActiveTab.value.document.type === "gql-request")
    ) {
      possibleActiveTab.value.document.request.name = requestUpdated.name
      nextTick(() => {
        possibleActiveTab.value.document.isDirty = false
      })
    }

    displayModalEditRequest(false)
  } else if (hasTeamWriteAccess.value) {
    modalLoadingState.value = true

    const requestID = editingRequestID.value
    const requestName = newName || request.name

    if (!requestID) return

    const data = {
      request: JSON.stringify(requestUpdated),
      title: requestName,
    }

    pipe(
      updateTeamRequest(requestID, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("request.renamed"))
          displayModalEditRequest(false)
        }
      )
    )()

    const possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID,
    })

    if (
      possibleTab &&
      (possibleTab.value.document.type === "request" ||
        possibleTab.value.document.type === "gql-request")
    ) {
      possibleTab.value.document.request.name = requestName
      nextTick(() => {
        possibleTab.value.document.isDirty = false
      })
    }
  }
}

type ResponseConfigPayload = {
  folderPath: string | undefined
  requestIndex: string
  request: HoppRESTRequest | HoppGQLRequest
  responseName: string
  responseID: string
}

const editResponse = (payload: ResponseConfigPayload) => {
  const { folderPath, requestIndex, request, responseID, responseName } =
    payload

  editingRequest.value = request
  editingRequestName.value = request.name ?? ""
  editingResponseID.value = responseID
  editingResponseName.value = responseName

  //need to store the old name for updating the response key
  editingResponseOldName.value = responseName
  if (collectionsType.value.type === "my-collections" && folderPath) {
    editingFolderPath.value = folderPath
    editingRequestIndex.value = parseInt(requestIndex)
    captureEditingRequestIdentity(folderPath, requestIndex)
  } else {
    editingRequestRefID.value = undefined
    editingRequestIdentityCount.value = 0
    editingRequestID.value = requestIndex
  }
  displayModalEditResponse(true)
}

const updateEditingResponse = (newName: string) => {
  let request = cloneDeep(editingRequest.value)
  if (!request) return

  const responseOldName = editingResponseOldName.value

  if (!responseOldName) return

  if (responseOldName !== newName) {
    // Convert object to entries array (preserving order)
    const entries = Object.entries(request.responses)

    // Replace the old key with the new key in the array
    const updatedEntries = entries.map(([key, value]) =>
      key === responseOldName
        ? [newName, { ...value, name: newName }]
        : [key, value]
    )

    // Convert the array back into an object
    request.responses = Object.fromEntries(updatedEntries)
  }

  if (collectionsType.value.type === "my-collections") {
    const folderPath = editingFolderPath.value
    let requestIndex = editingRequestIndex.value

    if (folderPath === null || requestIndex === null) return

    const resolvedIndex = resolveEditingRequestIndex(folderPath, requestIndex)

    if (resolvedIndex === -1) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      displayModalEditResponse(false)
      editingRequestRefID.value = undefined
      editingRequestIdentityCount.value = 0
      return
    }

    requestIndex = resolvedIndex

    const currentRequest = navigateToFolderWithIndexPath(
      restCollectionStore.value.state,
      folderPath.split("/").map((segment) => parseInt(segment, 10))
    )?.requests?.[requestIndex]

    if (!currentRequest) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      displayModalEditResponse(false)
      editingRequestRefID.value = undefined
      editingRequestIdentityCount.value = 0
      return
    }
    request = cloneDeep(currentRequest)

    if (responseOldName !== newName) {
      if (Object.prototype.hasOwnProperty.call(request.responses, newName)) {
        toast.error(`${t("error.request_changed_in_another_tab")}`)
        displayModalEditResponse(false)
        editingRequestRefID.value = undefined
        editingRequestIdentityCount.value = 0
        return
      }

      if (
        !Object.prototype.hasOwnProperty.call(
          request.responses,
          responseOldName
        )
      ) {
        toast.error(`${t("error.request_changed_in_another_tab")}`)
        displayModalEditResponse(false)
        editingRequestRefID.value = undefined
        editingRequestIdentityCount.value = 0
        return
      }

      const entries = Object.entries(request.responses)
      const updatedEntries = entries.map(([key, value]) =>
        key === responseOldName
          ? [newName, { ...value, name: newName }]
          : [key, value]
      )
      request.responses = Object.fromEntries(updatedEntries)
    }

    if (editingRequestRefID.value) {
      request._ref_id = editingRequestRefID.value
    }

    const possibleExampleActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex,
      folderPath,
      exampleID: editingResponseID.value ?? undefined,
    })

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex,
      folderPath,
    })

    editRESTRequest(folderPath, requestIndex, request)

    if (
      possibleExampleActiveTab &&
      (possibleExampleActiveTab.value.document.type === "example-response" ||
        possibleExampleActiveTab.value.document.type === "gql-example-response")
    ) {
      possibleExampleActiveTab.value.document.response.name = newName

      nextTick(() => {
        const docType = possibleExampleActiveTab.value.document.type
        if (
          docType !== "example-response" &&
          docType !== "gql-example-response"
        )
          return

        possibleExampleActiveTab.value.document.isDirty = false
        possibleExampleActiveTab.value.document.saveContext = {
          originLocation: "user-collection",
          folderPath: folderPath,
          requestIndex: requestIndex,
          exampleID: editingResponseID.value!,
        }
      })
    }

    if (possibleRequestActiveTab) {
      setRequestTabResponses(possibleRequestActiveTab, request.responses)
    }

    displayModalEditResponse(false)

    toast.success(t("response.renamed"))
  } else if (hasTeamWriteAccess.value) {
    modalLoadingState.value = true

    const requestID = editingRequestID.value

    if (!requestID) return

    const data = {
      request: JSON.stringify(request),
      title: request.name,
    }

    pipe(
      updateTeamRequest(requestID, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("response.renamed"))
          displayModalEditResponse(false)
        }
      )
    )()

    const possibleActiveResponseTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID,
      exampleID: editingResponseID.value ?? undefined,
    })

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID,
    })

    if (
      possibleActiveResponseTab &&
      (possibleActiveResponseTab.value.document.type === "example-response" ||
        possibleActiveResponseTab.value.document.type ===
          "gql-example-response")
    ) {
      possibleActiveResponseTab.value.document.response.name = newName
      nextTick(() => {
        const docType = possibleActiveResponseTab.value.document.type
        if (
          docType !== "example-response" &&
          docType !== "gql-example-response"
        )
          return
        possibleActiveResponseTab.value.document.isDirty = false
        possibleActiveResponseTab.value.document.saveContext = {
          originLocation: "team-collection",
          requestID,
          exampleID: editingResponseID.value!,
        }
      })
    }

    if (possibleRequestActiveTab) {
      setRequestTabResponses(possibleRequestActiveTab, request.responses)
    }
  }
}

const duplicateRequest = async (payload: {
  folderPath: string
  request: HoppRESTRequest | HoppGQLRequest
}) => {
  const { folderPath, request } = payload
  if (!folderPath) return

  const { id: _, ...requestWithoutID } = request
  const cloned = cloneDeep(requestWithoutID)
  const newRequest = {
    ...cloned,
    _ref_id: generateUniqueRefId("req"),
    name: `${request.name} - ${t("action.duplicate")}`,
  } as HoppRESTRequest | HoppGQLRequest

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    saveRESTRequestAs(folderPath, newRequest)
    toast.success(t("request.duplicated"))
  } else if (hasTeamWriteAccess.value) {
    duplicateRequestLoading.value = true

    if (!collectionsType.value.selectedTeam) return

    const data = {
      request: JSON.stringify(newRequest),
      teamID: collectionsType.value.selectedTeam.teamID,
      title: `${request.name} - ${t("action.duplicate")}`,
    }

    pipe(
      createRequestInCollection(folderPath, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          duplicateRequestLoading.value = false
        },
        () => {
          duplicateRequestLoading.value = false
          toast.success(t("request.duplicated"))
          displayModalAddRequest(false)
        }
      )
    )()
  }
}

const duplicateResponse = async (payload: ResponseConfigPayload) => {
  const { folderPath, requestIndex, request, responseName } = payload

  const response = request.responses[responseName]

  if (!response || !folderPath || !requestIndex) return

  const newName = `${responseName} - ${t("action.duplicate")}`

  // if the new name is already taken, show a toast and return
  if (Object.keys(request.responses).includes(newName)) {
    toast.error(t("response.duplicate_name_error"))
    return
  }

  const newResponse = {
    ...cloneDeep(response),
    name: newName,
  }

  const updatedRequest = {
    ...request,
    responses: {
      ...request.responses,
      [newResponse.name]: newResponse,
    },
  }

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    editRESTRequest(folderPath, parseInt(requestIndex), updatedRequest)
    toast.success(t("response.duplicated"))

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex: parseInt(requestIndex),
      folderPath,
    })

    if (possibleRequestActiveTab) {
      setRequestTabResponses(possibleRequestActiveTab, updatedRequest.responses)
    }
  } else if (hasTeamWriteAccess.value) {
    duplicateRequestLoading.value = true

    if (!collectionsType.value.selectedTeam) return

    const data = {
      request: JSON.stringify(updatedRequest),
      title: request.name,
    }

    pipe(
      updateTeamRequest(requestIndex, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("response.duplicated"))
          displayModalEditResponse(false)
        }
      )
    )()

    // update the request tab responses if it's open (REST or GQL)
    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID: requestIndex,
    })

    if (possibleRequestActiveTab) {
      setRequestTabResponses(possibleRequestActiveTab, updatedRequest.responses)
    }
  }
}

const addExample = (payload: {
  folderPath: string
  request: HoppRESTRequest | HoppGQLRequest
  requestIndex: string | number
}) => {
  const { folderPath, request, requestIndex } = payload

  // Defensive check to ensure request is valid
  if (!request || typeof request !== "object") {
    console.error("Invalid request object:", request)
    toast.error(t("error.invalid_request"))
    return
  }

  // Additional validation for required request properties — accept either the
  // REST endpoint or the GQL url as proof we have a real request.
  const hasUrl = isGQLRequest(request)
    ? !!request.url
    : !!(request as HoppRESTRequest).endpoint
  if (!request.name && !hasUrl) {
    console.error("Request missing required properties:", request)
    toast.error(t("error.invalid_request"))
    return
  }

  editingRequest.value = request
  editingRequestName.value = request.name ?? ""
  editingResponseName.value = ""
  editingResponseOldName.value = ""

  if (collectionsType.value.type === "my-collections" && folderPath) {
    editingFolderPath.value = folderPath
    editingRequestIndex.value = parseInt(requestIndex.toString())
  } else {
    editingRequestID.value = requestIndex.toString()
  }
  displayModalAddExample(true)
}

const onAddExample = async () => {
  const exampleName = editingResponseName.value.trim()

  if (!exampleName) {
    toast.error(t("response.invalid_name"))
    return
  }

  const request = editingRequest.value
  if (!request || !request.name) {
    toast.error(t("error.invalid_request"))
    return
  }

  // GQL examples have a parallel-but-distinct shape (GQL originalRequest,
  // no method/params/body). Handle them via the gql-example-response tab type.
  if (isGQLRequest(request)) {
    await addGQLExample(request, exampleName)
    return
  }

  // Check if example name already exists
  if (request.responses && request.responses[exampleName]) {
    toast.error(t("response.duplicate_name_error"))
    return
  }

  // Create the original request from the parent request
  const originalRequest = makeHoppRESTResponseOriginalRequest({
    name: request.name,
    method: request.method,
    endpoint: request.endpoint,
    headers: request.headers,
    params: request.params,
    body: request.body,
    auth: request.auth,
    requestVariables: request.requestVariables,
  })

  // Create a new example response with default values and original request
  const newExample: HoppRESTRequestResponse = {
    name: exampleName,
    code: 200,
    status: "OK",
    headers: [],
    body: "",
    originalRequest,
  }

  // Calculate the new example's index (will be used as exampleID)
  const existingResponsesCount = request.responses
    ? Object.keys(request.responses).length
    : 0
  const newExampleID = existingResponsesCount.toString()

  const updatedRequest = {
    ...request,
    responses: {
      ...request.responses,
      [exampleName]: newExample,
    },
  }

  if (collectionsType.value.type === "my-collections") {
    const folderPath = editingFolderPath.value
    const requestIndex = editingRequestIndex.value

    if (folderPath === null || requestIndex === null) return

    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return

    editRESTRequest(folderPath, requestIndex, updatedRequest)
    toast.success(t("response.saved"))

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex,
      folderPath,
    })

    // Update request tab responses if it's open
    if (
      possibleRequestActiveTab &&
      possibleRequestActiveTab.value.document.type === "request"
    ) {
      possibleRequestActiveTab.value.document.request.responses =
        updatedRequest.responses
    }

    // Close the modal first
    displayModalAddExample(false)

    // Open the new example in a new tab
    tabs.createNewTab({
      response: {
        ...cloneDeep(newExample),
        name: exampleName,
      },
      isDirty: false,
      type: "example-response",
      saveContext: {
        originLocation: "user-collection",
        folderPath: folderPath,
        requestIndex: requestIndex,
        exampleID: newExampleID,
      },
      inheritedProperties: cascadeParentCollectionForProperties(
        folderPath,
        "rest"
      ),
    })
  } else if (hasTeamWriteAccess.value) {
    modalLoadingState.value = true

    if (!editingRequestID.value) return

    // Double-check request is still valid before proceeding
    if (!request || !request.name) {
      toast.error(t("error.invalid_request"))
      modalLoadingState.value = false
      return
    }

    const data = {
      requestID: editingRequestID.value,
      data: {
        title: request.name,
        request: JSON.stringify(updatedRequest),
      },
    }

    pipe(
      runMutation(UpdateRequestDocument, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("response.saved"))
          displayModalAddExample(false)

          const requestID = editingRequestID.value
          const collectionID = editingFolderPath.value

          if (!requestID) return

          // Update the request tab responses if it's open
          const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
            originLocation: "team-collection",
            requestID: requestID,
          })

          if (
            possibleRequestActiveTab &&
            possibleRequestActiveTab.value.document.type === "request"
          ) {
            possibleRequestActiveTab.value.document.request.responses =
              updatedRequest.responses
          }

          // Open the new example in a new tab
          tabs.createNewTab({
            response: {
              ...cloneDeep(newExample),
              name: exampleName,
            },
            isDirty: false,
            type: "example-response",
            saveContext: {
              originLocation: "team-collection",
              requestID: requestID,
              collectionID: collectionID ?? undefined,
              exampleID: newExampleID,
            },
            inheritedProperties: collectionID
              ? teamCollectionService.cascadeParentCollectionForProperties(
                  collectionID
                )
              : undefined,
          })
        }
      )
    )()

    return
  }
}

/**
 * GQL counterpart of the REST add-example flow inside `onAddExample`. Builds a
 * `HoppGQLRequestResponse` with an empty body, persists it under the parent
 * request's `responses` map, and opens it as a new `gql-example-response` tab.
 * Persistence goes through the REST mutation in both personal and team paths
 * because unified-workspace GQL bodies live in REST collection rows.
 */
const addGQLExample = async (request: HoppGQLRequest, exampleName: string) => {
  if (request.responses && request.responses[exampleName]) {
    toast.error(t("response.duplicate_name_error"))
    return
  }

  const originalRequest = makeHoppGQLResponseOriginalRequest({
    name: request.name,
    url: request.url,
    query: request.query,
    variables: request.variables,
    headers: request.headers,
    auth: request.auth,
  })

  // Stamp the operation identity from the request's document (first
  // operation — the one a run would execute) so the mock server can match
  // this example; without stamps the matcher skips it entirely
  let operationName: string | undefined
  let operationType: string | undefined
  try {
    const operation = parseGQLDocument(request.query).definitions.find(
      (definition): definition is OperationDefinitionNode =>
        definition.kind === "OperationDefinition"
    )
    if (operation) {
      operationType = operation.operation
      operationName = operation.name?.value
    }
  } catch (_e) {
    // Unparseable document — leave the example unstamped
  }

  const newExample: HoppGQLRequestResponse = {
    name: exampleName,
    code: 200,
    status: "OK",
    headers: [],
    body: "",
    originalRequest,
    ...(operationType ? { operationType } : {}),
    ...(operationName ? { operationName } : {}),
  }

  const newExampleID = Object.keys(request.responses ?? {}).length.toString()

  const updatedRequest: HoppGQLRequest = {
    ...request,
    responses: {
      ...(request.responses ?? {}),
      [exampleName]: newExample,
    },
  }

  if (collectionsType.value.type === "my-collections") {
    const folderPath = editingFolderPath.value
    const requestIndex = editingRequestIndex.value
    if (folderPath === null || requestIndex === null) return

    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return

    editRESTRequest(folderPath, requestIndex, updatedRequest)
    toast.success(t("response.saved"))

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex,
      folderPath,
    })
    if (
      possibleRequestActiveTab &&
      possibleRequestActiveTab.value.document.type === "gql-request"
    ) {
      possibleRequestActiveTab.value.document.request.responses =
        updatedRequest.responses
    }

    displayModalAddExample(false)

    tabs.createNewTab({
      response: { ...cloneDeep(newExample), name: exampleName },
      isDirty: false,
      type: "gql-example-response",
      saveContext: {
        originLocation: "user-collection",
        folderPath,
        requestIndex,
        exampleID: newExampleID,
      },
      inheritedProperties: cascadeParentCollectionForProperties(
        folderPath,
        "rest"
      ),
    })
    return
  }

  if (hasTeamWriteAccess.value) {
    if (!editingRequestID.value) return
    modalLoadingState.value = true

    const data = {
      requestID: editingRequestID.value,
      data: { title: request.name, request: JSON.stringify(updatedRequest) },
    }

    pipe(
      runMutation(UpdateRequestDocument, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("response.saved"))
          displayModalAddExample(false)

          const requestID = editingRequestID.value
          const collectionID = editingFolderPath.value
          if (!requestID) return

          const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
            originLocation: "team-collection",
            requestID,
          })
          if (
            possibleRequestActiveTab &&
            possibleRequestActiveTab.value.document.type === "gql-request"
          ) {
            possibleRequestActiveTab.value.document.request.responses =
              updatedRequest.responses
          }

          tabs.createNewTab({
            response: { ...cloneDeep(newExample), name: exampleName },
            isDirty: false,
            type: "gql-example-response",
            saveContext: {
              originLocation: "team-collection",
              requestID,
              collectionID: collectionID ?? undefined,
              exampleID: newExampleID,
            },
            inheritedProperties: collectionID
              ? teamCollectionService.cascadeParentCollectionForProperties(
                  collectionID
                )
              : undefined,
          })
        }
      )
    )()
  }
}

const resolveEditingCollectionIndex = () => {
  if (!editingCollectionRefID.value)
    return editingCollectionIndex.value ?? -1

  return findRequestIndexByIdentity(
    myCollections.value,
    editingCollectionRefID.value,
    editingCollectionIndex.value ?? undefined,
    editingCollectionIdentityCount.value
  )
}

const removeCollection = (id: string) => {
  if (collectionsType.value.type === "my-collections") {
    const collectionIndex = parseInt(id)
    editingCollectionIndex.value = collectionIndex

    const identity = getRequestIdentity(
      navigateToFolderWithIndexPath(restCollectionStore.value.state, [
        collectionIndex,
      ])
    )
    editingCollectionRefID.value = identity
    editingCollectionIdentityCount.value = identity
      ? countRequestIdentityMatches(myCollections.value, identity)
      : 0
  } else editingCollectionID.value = id

  confirmModalTitle.value = `${t("confirm.remove_collection")}`
  displayConfirmModal(true)
}

/**
 * Used to delete both collections and folders
 * since folder is treated as collection in the BE.
 * @param collectionID - ID of the collection or folder to be deleted.
 */
const removeTeamCollectionOrFolder = async (collectionID: string) => {
  modalLoadingState.value = true

  await pipe(
    deleteCollection(collectionID),
    TE.match(
      (err: GQLError<string>) => {
        toast.error(`${getErrorMessage(err)}`)
        modalLoadingState.value = false
      },
      () => {
        modalLoadingState.value = false
        toast.success(t("state.deleted"))
        displayConfirmModal(false)
      }
    )
  )()
}

const onRemoveCollection = async () => {
  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    const resolvedCollectionIndex = resolveEditingCollectionIndex()
    if (resolvedCollectionIndex === -1) {
      if (editingCollectionRefID.value) {
        toast.error(t("error.request_changed_in_another_tab"))
        displayConfirmModal(false)
      }
      return
    }
    editingCollectionIndex.value = resolvedCollectionIndex
    const collectionIndex = resolvedCollectionIndex

    const collectionToRemove =
      collectionIndex || collectionIndex === 0
        ? navigateToFolderWithIndexPath(restCollectionStore.value.state, [
            collectionIndex,
          ])
        : undefined

    if (collectionIndex === null) return

    if (
      isSelected({
        collectionIndex,
        collectionRefID: getRequestIdentity(collectionToRemove),
      })
    ) {
      emit("select", null)
    }

    removeRESTCollection(
      collectionIndex,
      collectionToRemove ? collectionToRemove.id : undefined
    )

    resolveSaveContextOnCollectionReorder({
      lastIndex: collectionIndex,
      newIndex: -1,
      folderPath: "", // root folder
      length: myCollections.value.length,
    })

    toast.success(t("state.deleted"))
    displayConfirmModal(false)

    if (collectionToRemove) {
      flushLocalStoresForCollectionTree(collectionToRemove)
    }
  } else if (hasTeamWriteAccess.value) {
    const collectionID = editingCollectionID.value

    if (!collectionID) return

    if (
      isSelected({
        collectionID,
      })
    ) {
      emit("select", null)
    }

    // Capture the subtree BEFORE the mutation so the
    // team-collection-removed subscription can't drop it from FE state
    // before we flush nested entries.
    const subtreeSnapshot =
      teamCollectionService.findCollectionByID(collectionID)

    removeTeamCollectionOrFolder(collectionID).then(() => {
      resetTeamRequestsContext()

      if (subtreeSnapshot) {
        flushLocalStoresForTeamCollectionTree(subtreeSnapshot)
      } else if (collectionID) {
        // Snapshot miss (already removed from tree). Flush at least the
        // top-level id so the secret service doesn't leak this entry.
        secretEnvironmentService.deleteSecretEnvironment(collectionID)
        currentEnvironmentValueService.deleteEnvironment(collectionID)
      }
    })
  }
}

const removeFolder = (id: string) => {
  if (collectionsType.value.type === "my-collections")
    editingFolderPath.value = id
  else editingCollectionID.value = id

  confirmModalTitle.value = `${t("confirm.remove_folder")}`
  displayConfirmModal(true)
}

const onRemoveFolder = async () => {
  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    const folderPath = editingFolderPath.value

    if (!folderPath) return

    if (
      isSelected({
        folderPath,
      })
    ) {
      emit("select", null)
    }

    const folderToRemove = folderPath
      ? navigateToFolderWithIndexPath(
          restCollectionStore.value.state,
          folderPath.split("/").map((i) => parseInt(i))
        )
      : undefined

    removeRESTFolder(folderPath, folderToRemove ? folderToRemove.id : undefined)

    const parentFolder = folderPath.split("/").slice(0, -1).join("/") // remove last folder to get parent folder
    resolveSaveContextOnCollectionReorder({
      lastIndex: pathToLastIndex(folderPath),
      newIndex: -1,
      folderPath: parentFolder,
      length: getFoldersByPath(myCollections.value, parentFolder).length,
    })

    toast.success(t("state.deleted"))
    displayConfirmModal(false)

    if (folderToRemove) {
      flushLocalStoresForCollectionTree(folderToRemove)
    }
  } else if (hasTeamWriteAccess.value) {
    const collectionID = editingCollectionID.value

    if (!collectionID) return

    if (
      isSelected({
        collectionID,
      })
    ) {
      emit("select", null)
    }

    const subtreeSnapshot =
      teamCollectionService.findCollectionByID(collectionID)

    removeTeamCollectionOrFolder(collectionID).then(() => {
      resetTeamRequestsContext()

      if (subtreeSnapshot) {
        flushLocalStoresForTeamCollectionTree(subtreeSnapshot)
      } else if (collectionID) {
        secretEnvironmentService.deleteSecretEnvironment(collectionID)
        currentEnvironmentValueService.deleteEnvironment(collectionID)
      }
    })
  }
}

const removeRequest = (payload: {
  folderPath: string | null
  requestIndex: string
}) => {
  const { folderPath, requestIndex } = payload
  if (collectionsType.value.type === "my-collections" && folderPath) {
    editingFolderPath.value = folderPath
    editingRequestIndex.value = parseInt(requestIndex)
    const capturedRequest = captureEditingRequestIdentity(
      folderPath,
      requestIndex
    )
    editingRequestName.value = capturedRequest?.name ?? editingRequestName.value
  } else {
    editingRequestRefID.value = undefined
    editingRequestIdentityCount.value = 0
    editingRequestID.value = requestIndex
  }
  confirmModalTitle.value = `${t("confirm.remove_request")}`
  displayConfirmModal(true)
}

const onRemoveRequest = async () => {
  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    const folderPath = editingFolderPath.value
    let requestIndex = editingRequestIndex.value

    if (folderPath === null || requestIndex === null) return

    const folderRequests = navigateToFolderWithIndexPath(
      restCollectionStore.value.state,
      folderPath.split("/").map((i) => parseInt(i))
    )?.requests

    const resolvedIndex = findRequestIndexByIdentity(
      folderRequests ?? [],
      editingRequestRefID.value,
      requestIndex,
      editingRequestIdentityCount.value
    )

    if (!folderRequests || resolvedIndex === -1) {
      toast.error(`${t("error.request_changed_in_another_tab")}`)
      displayConfirmModal(false)
      editingRequestRefID.value = undefined
      editingRequestIdentityCount.value = 0
      return
    }

    requestIndex = resolvedIndex

    if (
      isSelected({
        folderPath,
        requestIndex,
      })
    ) {
      emit("select", null)
    }

    const possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      folderPath,
      requestIndex,
    })

    if (possibleTab) {
      const doc = possibleTab.value.document
      if (doc.type === "request") {
        doc.saveContext = null
        doc.isDirty = true
        doc.request.responses = {}
        doc.inheritedProperties = undefined
      } else if (doc.type === "gql-request") {
        doc.saveContext = null
        doc.isDirty = true
        doc.request.responses = {}
        doc.inheritedProperties = undefined
      }
    }

    const requestToRemove = navigateToFolderWithIndexPath(
      restCollectionStore.value.state,
      folderPath.split("/").map((i) => parseInt(i))
    )?.requests[requestIndex]

    removeRESTRequest(
      folderPath,
      requestIndex,
      requestToRemove?.id || editingRequestRefID.value
    )

    // the same function is used to reorder requests since after removing, it's basically doing reorder
    resolveSaveContextOnRequestReorder({
      lastIndex: requestIndex,
      newIndex: -1,
      folderPath,
      length: getRequestsByPath(myCollections.value, folderPath).length,
    })

    editingRequestRefID.value = undefined
    editingRequestIdentityCount.value = 0
    toast.success(t("state.deleted"))
    displayConfirmModal(false)
  } else if (hasTeamWriteAccess.value) {
    const requestID = editingRequestID.value

    if (!requestID) return

    if (
      isSelected({
        requestID,
      })
    ) {
      emit("select", null)
    }

    modalLoadingState.value = true

    pipe(
      deleteTeamRequest(requestID),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("state.deleted"))
          displayConfirmModal(false)
        }
      )
    )()

    // If there is a tab attached to this request, dissociate its state and mark it dirty
    const possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID,
    })

    if (possibleTab) {
      const doc = possibleTab.value.document
      if (doc.type === "request") {
        doc.saveContext = null
        doc.isDirty = true
        doc.request.responses = {}
        doc.inheritedProperties = undefined
      } else if (doc.type === "gql-request") {
        doc.saveContext = null
        doc.isDirty = true
        doc.request.responses = {}
        doc.inheritedProperties = undefined
      }
    }
  }
}

const removeResponse = (payload: ResponseConfigPayload) => {
  const { folderPath, requestIndex, request, responseID, responseName } =
    payload
  if (collectionsType.value.type === "my-collections" && folderPath) {
    editingFolderPath.value = folderPath
    editingRequestIndex.value = parseInt(requestIndex)
    editingResponseID.value = responseID
    editingRequest.value = request
    editingResponseName.value = responseName
  } else {
    editingRequestID.value = requestIndex
    editingResponseID.value = payload.responseID
    editingRequest.value = request
    editingResponseName.value = responseName
  }
  confirmModalTitle.value = `${t("confirm.remove_response")}`
  displayConfirmModal(true)
}

const onRemoveResponse = async () => {
  const request = cloneDeep(editingRequest.value)

  if (!request) return

  const responseName = editingResponseName.value
  const responseID = editingResponseID.value

  delete request.responses[responseName]

  const requestUpdated: HoppRESTRequest | HoppGQLRequest = {
    ...request,
  }

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    const folderPath = editingFolderPath.value
    const requestIndex = editingRequestIndex.value

    if (folderPath === null || requestIndex === null) return

    editRESTRequest(folderPath, requestIndex, requestUpdated)

    const possibleActiveResponseTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      folderPath,
      requestIndex,
      exampleID: responseID ?? undefined,
    })

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex,
      folderPath,
    })

    // If there is a tab attached to this response (REST or GQL example), close
    // it and set the active tab to the first one.
    if (
      possibleActiveResponseTab &&
      (possibleActiveResponseTab.value.document.type === "example-response" ||
        possibleActiveResponseTab.value.document.type ===
          "gql-example-response")
    ) {
      const activeTabs = tabs.getActiveTabs()

      // if the last tab is the one we are closing, we need to create a new tab
      if (
        activeTabs.value.length === 1 &&
        activeTabs.value[0].id === possibleActiveResponseTab.value.id
      ) {
        tabs.createNewTab({
          request: getDefaultRESTRequest(),
          isDirty: false,
          type: "request",
          saveContext: undefined,
        })
        tabs.closeTab(possibleActiveResponseTab.value.id)
      } else {
        tabs.closeTab(possibleActiveResponseTab.value.id)
        tabs.setActiveTab(activeTabs.value[0].id)
      }
    }

    if (possibleRequestActiveTab) {
      setRequestTabResponses(possibleRequestActiveTab, requestUpdated.responses)
    }

    toast.success(t("state.deleted"))
    displayConfirmModal(false)
  } else if (hasTeamWriteAccess.value) {
    const requestID = editingRequestID.value

    if (!requestID) return

    modalLoadingState.value = true

    const data = {
      request: JSON.stringify(requestUpdated),
      title: request.name,
    }

    pipe(
      updateTeamRequest(requestID, data),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          modalLoadingState.value = false
        },
        () => {
          modalLoadingState.value = false
          toast.success(t("state.deleted"))
          displayConfirmModal(false)
        }
      )
    )()

    const possibleActiveResponseTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID,
      exampleID: responseID ?? undefined,
    })

    const possibleRequestActiveTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID,
    })

    // If there is a tab attached to this response (REST or GQL example), close
    // it and set the active tab to the first one.
    if (
      possibleActiveResponseTab &&
      (possibleActiveResponseTab.value.document.type === "example-response" ||
        possibleActiveResponseTab.value.document.type ===
          "gql-example-response")
    ) {
      const activeTabs = tabs.getActiveTabs()

      // if the last tab is the one we are closing, we need to create a new tab
      if (
        activeTabs.value.length === 1 &&
        activeTabs.value[0].id === possibleActiveResponseTab.value.id
      ) {
        tabs.createNewTab({
          request: getDefaultRESTRequest(),
          isDirty: false,
          type: "request",
          saveContext: undefined,
        })
        tabs.closeTab(possibleActiveResponseTab.value.id)
      } else {
        tabs.closeTab(possibleActiveResponseTab.value.id)
        tabs.setActiveTab(activeTabs.value[0].id)
      }
    }

    if (possibleRequestActiveTab) {
      setRequestTabResponses(possibleRequestActiveTab, requestUpdated.responses)
    }
  }
}

// The request is picked in the save request as modal
const selectPicked = (payload: Picked | null) => {
  emit("select", payload)
}

/**
 * This function is called when the user clicks on a request
 * @param selectedRequest The request that the user clicked on emitted from the collection tree
 */
const selectRequest = (selectedRequest: {
  request: HoppRESTRequest | HoppGQLRequest
  folderPath: string
  requestIndex: string
  isActive: boolean
}) => {
  const { request, folderPath, requestIndex } = selectedRequest
  // If there is a request with this save context, switch into it
  let possibleTab = null

  if (collectionsType.value.type === "team-collections") {
    let inheritedProperties: HoppInheritedProperty | undefined = undefined

    if (filterTexts.value.length > 0) {
      const collectionID = folderPath.split("/").at(-1)

      if (!collectionID) return

      inheritedProperties =
        cascadeParentCollectionForPropertiesForSearchResults(collectionID)
    } else {
      inheritedProperties =
        teamCollectionService.cascadeParentCollectionForProperties(folderPath)
    }

    const isGql = isGQLRequest(request)

    const possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID: requestIndex,
    })

    if (possibleTab) {
      tabs.setActiveTab(possibleTab.value.id)
    } else if (isGql) {
      tabs.createNewTab({
        type: "gql-request",
        request: cloneDeep(request) as HoppGQLRequest,
        isDirty: false,
        cursorPosition: 0,
        saveContext: {
          originLocation: "team-collection",
          requestID: requestIndex,
          collectionID: folderPath,
          exampleID: undefined,
          requestRefID: request.id,
        },
        inheritedProperties: inheritedProperties,
      })
    } else {
      tabs.createNewTab({
        type: "request",
        request: cloneDeep(request) as HoppRESTRequest,
        isDirty: false,
        saveContext: {
          originLocation: "team-collection",
          requestID: requestIndex,
          collectionID: folderPath,
          exampleID: undefined,
          requestRefID: request.id,
        },
        inheritedProperties: inheritedProperties,
      })
    }
  } else {
    const isGql = isGQLRequest(request)

    possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex: parseInt(requestIndex),
      folderPath: folderPath!,
      requestRefID: request._ref_id ?? request.id,
    })

    if (possibleTab) {
      tabs.setActiveTab(possibleTab.value.id)
    } else if (isGql) {
      tabs.createNewTab({
        type: "gql-request",
        request: cloneDeep(request) as HoppGQLRequest,
        isDirty: false,
        cursorPosition: 0,
        saveContext: {
          originLocation: "user-collection",
          folderPath: folderPath!,
          requestIndex: parseInt(requestIndex),
          requestRefID: request._ref_id ?? request.id,
        },
        inheritedProperties: cascadeParentCollectionForProperties(
          folderPath,
          "rest"
        ),
      })
    } else {
      tabs.createNewTab({
        type: "request",
        request: cloneDeep(request) as HoppRESTRequest,
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: folderPath!,
          requestIndex: parseInt(requestIndex),
          requestRefID: request._ref_id ?? request.id,
        },
        inheritedProperties: cascadeParentCollectionForProperties(
          folderPath,
          "rest"
        ),
      })
    }
  }
}

const selectResponse = (payload: {
  folderPath: string
  requestIndex: string
  responseName: string
  request: HoppRESTRequest | HoppGQLRequest
  responseID: string
}) => {
  const { folderPath, requestIndex, responseName, request, responseID } =
    payload

  // GQL examples have their own tab document type (`gql-example-response`)
  // backed by a GQL-shaped response payload; route there instead of the REST
  // `example-response` path which renders REST-only components.
  if (isGQLRequest(request)) {
    const gqlResponse = request.responses[responseName]
    if (!gqlResponse) return

    if (collectionsType.value.type === "my-collections") {
      const possibleTab = tabs.getTabRefWithSaveContext({
        originLocation: "user-collection",
        requestIndex: parseInt(requestIndex),
        folderPath: folderPath!,
        exampleID: responseID,
      })

      if (possibleTab) {
        tabs.setActiveTab(possibleTab.value.id)
      } else {
        tabs.createNewTab({
          response: {
            ...cloneDeep(gqlResponse),
            name: responseName,
          },
          isDirty: false,
          type: "gql-example-response",
          saveContext: {
            originLocation: "user-collection",
            folderPath: folderPath!,
            requestIndex: parseInt(requestIndex),
            exampleID: responseID,
          },
          inheritedProperties: cascadeParentCollectionForProperties(
            folderPath,
            "rest"
          ),
        })
      }
    } else {
      const possibleTab = tabs.getTabRefWithSaveContext({
        originLocation: "team-collection",
        requestID: requestIndex,
        exampleID: responseID,
      })

      if (possibleTab) {
        tabs.setActiveTab(possibleTab.value.id)
      } else {
        tabs.createNewTab({
          response: {
            ...cloneDeep(gqlResponse),
            name: responseName,
          },
          isDirty: false,
          type: "gql-example-response",
          saveContext: {
            originLocation: "team-collection",
            requestID: requestIndex,
            collectionID: folderPath,
            exampleID: responseID,
          },
          inheritedProperties:
            teamCollectionService.cascadeParentCollectionForProperties(
              folderPath
            ),
        })
      }
    }
    return
  }

  const response = request.responses[responseName]

  if (collectionsType.value.type === "my-collections") {
    const possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      requestIndex: parseInt(requestIndex),
      folderPath: folderPath!,
      exampleID: responseID,
    })

    if (possibleTab) {
      tabs.setActiveTab(possibleTab.value.id)
    } else {
      tabs.createNewTab({
        response: {
          ...cloneDeep(response),
          name: responseName,
        },
        isDirty: false,
        type: "example-response",
        saveContext: {
          originLocation: "user-collection",
          folderPath: folderPath!,
          requestIndex: parseInt(requestIndex),
          exampleID: responseID,
        },
        inheritedProperties: cascadeParentCollectionForProperties(
          folderPath,
          "rest"
        ),
      })
    }
  } else {
    const possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "team-collection",
      requestID: requestIndex,
      exampleID: responseID,
    })

    if (possibleTab) {
      tabs.setActiveTab(possibleTab.value.id)
    } else {
      tabs.createNewTab({
        response: {
          ...cloneDeep(response),
          name: responseName,
        },
        isDirty: false,
        type: "example-response",
        saveContext: {
          originLocation: "team-collection",
          requestID: requestIndex,
          collectionID: folderPath,
          exampleID: responseID,
        },
        inheritedProperties:
          teamCollectionService.cascadeParentCollectionForProperties(
            folderPath
          ),
      })
    }
  }
}

/**
 * Used to get the index of the request from the path
 * @param path The path of the request
 * @returns The index of the request
 */
const pathToLastIndex = (path: string) => {
  const pathArr = path.split("/")
  return parseInt(pathArr[pathArr.length - 1])
}

/**
 * This function is called when the user drops the request inside a collection
 * @param payload Object that contains the folder path, request index and the destination collection index
 */
const dropRequest = async (payload: {
  folderPath?: string | undefined
  requestIndex: string
  destinationCollectionIndex: string
  destinationParentPath?: string
  requestRefID?: string
}) => {
  const {
    folderPath,
    requestIndex,
    destinationCollectionIndex,
    destinationParentPath,
    requestRefID,
  } = payload

  if (!requestIndex || !destinationCollectionIndex || !folderPath) return

  let possibleTab = null

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    possibleTab = tabs.getTabRefWithSaveContext({
      originLocation: "user-collection",
      folderPath,
      requestIndex: pathToLastIndex(requestIndex),
      requestRefID,
    })

    if (
      possibleTab &&
      (possibleTab.value.document.type === "request" ||
        possibleTab.value.document.type === "gql-request")
    ) {
      possibleTab.value.document.saveContext = {
        originLocation: "user-collection",
        folderPath: destinationCollectionIndex,
        requestIndex: getRequestsByPath(
          myCollections.value,
          destinationCollectionIndex
        ).length,
        requestRefID: possibleTab.value.document.request._ref_id,
      }

      possibleTab.value.document.inheritedProperties =
        cascadeParentCollectionForProperties(destinationCollectionIndex, "rest")
    }

    // When it's drop it's basically getting deleted from last folder. reordering last folder accordingly
    resolveSaveContextOnRequestReorder({
      lastIndex: pathToLastIndex(requestIndex),
      newIndex: -1, // being deleted from last folder
      folderPath,
      length: getRequestsByPath(myCollections.value, folderPath).length,
    })
    moveRESTRequest(
      folderPath,
      pathToLastIndex(requestIndex),
      destinationCollectionIndex
    )

    toast.success(`${t("request.moved")}`)
    draggingToRoot.value = false
  } else if (hasTeamWriteAccess.value) {
    // add the request index to the loading array
    requestMoveLoading.value.push(requestIndex)

    pipe(
      moveRESTTeamRequest(destinationCollectionIndex, requestIndex),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          requestMoveLoading.value.splice(
            requestMoveLoading.value.indexOf(requestIndex),
            1
          )
        },
        () => {
          // remove the request index from the loading array
          requestMoveLoading.value.splice(
            requestMoveLoading.value.indexOf(requestIndex),
            1
          )

          possibleTab = tabs.getTabRefWithSaveContext({
            originLocation: "team-collection",
            requestID: requestIndex,
          })

          if (
            possibleTab &&
            (possibleTab.value.document.type === "request" ||
              possibleTab.value.document.type === "gql-request")
          ) {
            possibleTab.value.document.saveContext = {
              originLocation: "team-collection",
              requestID: requestIndex,
              collectionID: destinationParentPath ?? destinationCollectionIndex,
            }
            possibleTab.value.document.inheritedProperties =
              teamCollectionService.cascadeParentCollectionForProperties(
                destinationParentPath ?? destinationCollectionIndex
              )
          }
          toast.success(`${t("request.moved")}`)
        }
      )
    )()
  }
}

/**
 * @param path The path of the collection or request
 * @returns The index of the collection or request
 */
const pathToIndex = (path: string) => {
  const pathArr = path.split("/")
  return pathArr
}

/**
 * Used to check if the collection exist as the parent of the childrens
 * @param collectionIndexDragged The index of the collection dragged
 * @param destinationCollectionIndex The index of the destination collection
 * @returns True if the collection exist as the parent of the childrens
 */
const checkIfCollectionIsAParentOfTheChildren = (
  collectionIndexDragged: string,
  destinationCollectionIndex: string
) => {
  const collectionDraggedPath = pathToIndex(collectionIndexDragged)
  const destinationCollectionPath = pathToIndex(destinationCollectionIndex)

  if (collectionDraggedPath.length < destinationCollectionPath.length) {
    const slicedDestinationCollectionPath = destinationCollectionPath.slice(
      0,
      collectionDraggedPath.length
    )
    if (isEqual(slicedDestinationCollectionPath, collectionDraggedPath)) {
      return true
    }
    return false
  }

  return false
}

const isMoveToSameLocation = (
  draggedItemPath: string,
  destinationPath: string
) => {
  const draggedItemPathArr = pathToIndex(draggedItemPath)
  const destinationPathArr = pathToIndex(destinationPath)

  if (draggedItemPathArr.length > 0) {
    const draggedItemParentPathArr = draggedItemPathArr.slice(
      0,
      draggedItemPathArr.length - 1
    )

    if (isEqual(draggedItemParentPathArr, destinationPathArr)) {
      return true
    }
    return false
  }
}

/**
 * This function is called when the user moves the collection
 * to a different collection or folder
 * @param payload - object containing the collection index dragged and the destination collection index
 */
const dropCollection = async (payload: {
  collectionIndexDragged: string
  destinationCollectionIndex: string
  destinationParentPath?: string
  currentParentIndex?: string
}) => {
  const {
    collectionIndexDragged,
    destinationCollectionIndex,
    destinationParentPath,
    currentParentIndex,
  } = payload
  if (!collectionIndexDragged || !destinationCollectionIndex) return
  if (collectionIndexDragged === destinationCollectionIndex) return

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    if (
      checkIfCollectionIsAParentOfTheChildren(
        collectionIndexDragged,
        destinationCollectionIndex
      )
    ) {
      toast.error(`${t("team.parent_coll_move")}`)
      return
    }

    //check if the collection is being moved to its own parent
    if (
      isMoveToSameLocation(collectionIndexDragged, destinationCollectionIndex)
    ) {
      return
    }

    const parentFolder = collectionIndexDragged
      .split("/")
      .slice(0, -1)
      .join("/") // remove last folder to get parent folder
    const totalFoldersOfDestinationCollection =
      getFoldersByPath(myCollections.value, destinationCollectionIndex).length -
      (parentFolder === destinationCollectionIndex ? 1 : 0)

    moveRESTFolder(collectionIndexDragged, destinationCollectionIndex)

    resolveSaveContextOnCollectionReorder(
      {
        lastIndex: pathToLastIndex(collectionIndexDragged),
        newIndex: -1,
        folderPath: parentFolder,
        length: getFoldersByPath(myCollections.value, parentFolder).length,
      },
      "drop"
    )

    const newCollectionPath = `${destinationCollectionIndex}/${totalFoldersOfDestinationCollection}`

    updateSaveContextForAffectedRequests(
      collectionIndexDragged,
      newCollectionPath
    )

    updateInheritedPropertiesForAffectedRequests(newCollectionPath, "rest")

    draggingToRoot.value = false
    toast.success(`${t("collection.moved")}`)
  } else if (hasTeamWriteAccess.value) {
    // add the collection index to the loading array
    collectionMoveLoading.value.push(collectionIndexDragged)
    pipe(
      moveRESTTeamCollection(
        collectionIndexDragged,
        destinationCollectionIndex
      ),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          collectionMoveLoading.value.splice(
            collectionMoveLoading.value.indexOf(collectionIndexDragged),
            1
          )
        },
        () => {
          toast.success(`${t("collection.moved")}`)
          // remove the collection index from the loading array
          collectionMoveLoading.value.splice(
            collectionMoveLoading.value.indexOf(collectionIndexDragged),
            1
          )

          if (destinationParentPath) {
            updateSaveContextForAffectedRequests(
              currentParentIndex || collectionIndexDragged,
              `${destinationParentPath}/${collectionIndexDragged}`
            )
          }

          setTimeout(() => {
            updateInheritedPropertiesForAffectedRequests(
              `${destinationParentPath}/${collectionIndexDragged}`,
              "rest"
            )
          }, 300)
        }
      )
    )()
  }
}

/**
 * Checks if the collection is already in the root
 * @param id - path of the collection, null if it's in the root
 * @returns boolean - true if the collection is already in the root
 */
const isAlreadyInRoot = (id: string | null) => {
  // If there is no id, it means the collection is in the root
  if (!id) return true

  const indexPath = pathToIndex(id)
  return indexPath.length === 1
}

/**
 * This function is called when the user drops the collection
 * to the root
 * @param payload - object containing the collection index dragged
 */
const dropToRoot = async ({ dataTransfer }: DragEvent) => {
  if (dataTransfer) {
    const collectionIndexDragged = dataTransfer.getData("collectionIndex")
    const parentIndex = dataTransfer.getData("parentIndex")
    if (!collectionIndexDragged) return
    if (collectionsType.value.type === "my-collections") {
      const isValidToken = await handleTokenValidation()
      if (!isValidToken) return
      // check if the collection is already in the root
      if (isAlreadyInRoot(collectionIndexDragged)) {
        toast.error(`${t("collection.invalid_root_move")}`)
      } else {
        moveRESTFolder(collectionIndexDragged, null)
        toast.success(`${t("collection.moved")}`)

        const rootLength = myCollections.value.length

        updateSaveContextForAffectedRequests(
          collectionIndexDragged,
          `${rootLength - 1}`
        )

        updateInheritedPropertiesForAffectedRequests(
          `${rootLength - 1}`,
          "rest"
        )
      }

      draggingToRoot.value = false
    } else if (hasTeamWriteAccess.value) {
      // add the collection index to the loading array
      collectionMoveLoading.value.push(collectionIndexDragged)

      // destination collection index is null since we are moving to root
      pipe(
        moveRESTTeamCollection(collectionIndexDragged, null),
        TE.match(
          (err: GQLError<string>) => {
            collectionMoveLoading.value.splice(
              collectionMoveLoading.value.indexOf(collectionIndexDragged),
              1
            )
            toast.error(`${getErrorMessage(err)}`)
          },
          () => {
            // remove the collection index from the loading array
            collectionMoveLoading.value.splice(
              collectionMoveLoading.value.indexOf(collectionIndexDragged),
              1
            )
            if (collectionIndexDragged && parentIndex) {
              updateSaveContextForAffectedRequests(parentIndex, null)
            }

            setTimeout(() => {
              updateInheritedPropertiesForAffectedRequests(
                `${collectionIndexDragged}`,
                "rest"
              )
            }, 300)
            toast.success(`${t("collection.moved")}`)
          }
        )
      )()
    }
  }
}

/**
 * Used to check if the request/collection is being moved to the same parent since reorder is only allowed within the same parent
 * @param draggedItem - path index of the dragged request
 * @param destinationItem - path index of the destination request
 * @param destinationCollectionIndex -  index of the destination collection
 * @returns boolean - true if the request is being moved to the same parent
 */
const isSameSameParent = (
  draggedItemPath: string,
  destinationItemPath: string | null,
  destinationCollectionIndex: string | null
) => {
  const draggedItemIndex = pathToIndex(draggedItemPath)

  // if the destinationItemPath and destinationCollectionIndex is null, it means the request is being moved to the root
  if (destinationItemPath === null && destinationCollectionIndex === null) {
    return draggedItemIndex.length === 1
  } else if (
    destinationItemPath === null &&
    destinationCollectionIndex !== null &&
    draggedItemIndex.length === 1
  ) {
    return draggedItemIndex[0] === destinationCollectionIndex
  } else if (
    destinationItemPath === null &&
    draggedItemIndex.length !== 1 &&
    destinationCollectionIndex !== null
  ) {
    const dragedItemParent = draggedItemIndex.slice(0, -1)

    return dragedItemParent.join("/") === destinationCollectionIndex
  }
  if (destinationItemPath === null) return false
  const destinationItemIndex = pathToIndex(destinationItemPath)

  // length of 1 means the request is in the root
  if (draggedItemIndex.length === 1 && destinationItemIndex.length === 1) {
    return true
  } else if (draggedItemIndex.length === destinationItemIndex.length) {
    const dragedItemParent = draggedItemIndex.slice(0, -1)
    const destinationItemParent = destinationItemIndex.slice(0, -1)
    if (isEqual(dragedItemParent, destinationItemParent)) {
      return true
    }
    return false
  }
  return false
}

/**
 * This function is called when the user updates the request order in a collection
 * @param payload - object containing the request index dragged and the destination request index
 *  with the destination collection index
 */
const updateRequestOrder = async (payload: {
  dragedRequestIndex: string
  destinationRequestIndex: string | null
  destinationCollectionIndex: string
}) => {
  const {
    dragedRequestIndex,
    destinationRequestIndex,
    destinationCollectionIndex,
  } = payload

  if (!dragedRequestIndex || !destinationCollectionIndex) return

  if (dragedRequestIndex === destinationRequestIndex) return

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    if (
      !isSameSameParent(
        dragedRequestIndex,
        destinationRequestIndex,
        destinationCollectionIndex
      )
    ) {
      toast.error(`${t("collection.different_parent")}`)
    } else {
      updateRESTRequestOrder(
        pathToLastIndex(dragedRequestIndex),
        destinationRequestIndex
          ? pathToLastIndex(destinationRequestIndex)
          : null,
        destinationCollectionIndex
      )

      toast.success(`${t("request.order_changed")}`)
    }
  } else if (hasTeamWriteAccess.value) {
    // add the request index to the loading array
    requestMoveLoading.value.push(dragedRequestIndex)

    pipe(
      updateOrderRESTTeamRequest(
        dragedRequestIndex,
        destinationRequestIndex,
        destinationCollectionIndex
      ),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          requestMoveLoading.value.splice(
            requestMoveLoading.value.indexOf(dragedRequestIndex),
            1
          )
        },
        () => {
          toast.success(`${t("request.order_changed")}`)

          // remove the request index from the loading array
          requestMoveLoading.value.splice(
            requestMoveLoading.value.indexOf(dragedRequestIndex),
            1
          )
        }
      )
    )()
  }
}

/**
 * This function is called when the user updates the collection or folder order
 * @param payload - object containing the collection index dragged and the destination collection index
 */
const updateCollectionOrder = async (payload: {
  dragedCollectionIndex: string
  destinationCollection: {
    destinationCollectionIndex: string | null
    destinationCollectionParentIndex: string | null
  }
}) => {
  const { dragedCollectionIndex, destinationCollection } = payload
  const { destinationCollectionIndex, destinationCollectionParentIndex } =
    destinationCollection
  if (!dragedCollectionIndex) return
  if (dragedCollectionIndex === destinationCollectionIndex) return

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    if (
      !isSameSameParent(
        dragedCollectionIndex,
        destinationCollectionIndex,
        destinationCollectionParentIndex
      )
    ) {
      toast.error(`${t("collection.different_parent")}`)
    } else {
      updateRESTCollectionOrder(
        dragedCollectionIndex,
        destinationCollectionIndex
      )
      resolveSaveContextOnCollectionReorder({
        lastIndex: pathToLastIndex(dragedCollectionIndex),
        newIndex: pathToLastIndex(
          destinationCollectionIndex ? destinationCollectionIndex : ""
        ),
        folderPath: dragedCollectionIndex.split("/").slice(0, -1).join("/"),
      })
      toast.success(`${t("collection.order_changed")}`)
    }
  } else if (hasTeamWriteAccess.value) {
    collectionMoveLoading.value.push(dragedCollectionIndex)
    pipe(
      updateOrderRESTTeamCollection(
        dragedCollectionIndex,
        destinationCollectionIndex
      ),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
          collectionMoveLoading.value.splice(
            collectionMoveLoading.value.indexOf(dragedCollectionIndex),
            1
          )
        },
        () => {
          toast.success(`${t("collection.order_changed")}`)
          collectionMoveLoading.value.splice(
            collectionMoveLoading.value.indexOf(dragedCollectionIndex),
            1
          )
        }
      )
    )()
  }
}
// Import - Export Collection functions

/**
 * Create a downloadable file from a collection and prompts the user to download it.
 * @param collectionJSON - JSON string of the collection
 * @param name - Name of the collection set as the file name
 */
const initializeDownloadCollection = async (
  collectionJSON: string,
  name: string | null
) => {
  const result = await platform.kernelIO.saveFileWithDialog({
    data: collectionJSON,
    contentType: "application/json",
    suggestedFilename: `${name ?? "collection"}.json`,
    filters: [
      {
        name: "Hoppscotch Collection JSON file",
        extensions: ["json"],
      },
    ],
  })

  if (result.type === "unknown" || result.type === "saved") {
    toast.success(t("state.download_started").toString())
    platform.analytics?.logEvent({
      type: "HOPP_EXPORT_COLLECTION",
      exporter: "json",
      platform: "rest",
    })
  }
}

/**
 * Entry point from the collection context menu. Opens the format-chooser
 * modal so the user can pick between Hoppscotch JSON and OpenAPI 3.1.
 */
const exportData = (collection: HoppCollection | TeamCollection) => {
  exportTargetCollection.value = collection
  showExportModal.value = true
}

/**
 * Native Hoppscotch JSON export (the original behavior of `exportData`).
 */
const doExportHoppCollection = async (
  collection: HoppCollection | TeamCollection
) => {
  // Strip `export {};\n` from `testScript` and `preRequestScript` fields, and
  // strip `_ref_id` / secret variable values via `stripCollectionTreeForStore`
  // so neither leaks into the exported file.
  const stringifyForExport = (coll: HoppCollection): string =>
    stripJsonSerializedModulePrefix(
      JSON.stringify(stripCollectionTreeForStore(coll), stripRefIdReplacer, 2)
    )

  exportLoading.value = true
  try {
    if (collectionsType.value.type === "my-collections") {
      const hoppColl = collection as HoppCollection
      await initializeDownloadCollection(
        stringifyForExport(hoppColl),
        hoppColl.name
      )
      return
    }

    if (!collection.id) return
    const teamID = collectionsType.value.selectedTeam?.teamID
    if (!teamID) return

    const result = await getTeamCollectionObject(teamID, collection.id)
    if (E.isLeft(result)) {
      const errMsg =
        typeof result.left === "string"
          ? result.left
          : getErrorMessage(result.left)
      toast.error(`${errMsg}`)
      return
    }
    const hoppColl = result.right
    await initializeDownloadCollection(
      stringifyForExport(hoppColl),
      hoppColl.name
    )
  } catch {
    toast.error(t("error.something_went_wrong"))
  }
}

const doExportOpenAPI = async (format: "json" | "yaml") => {
  const collection = exportTargetCollection.value
  if (!collection) return

  const thisGeneration = ++exportGeneration

  const saveOpenAPIDoc = async (
    openAPIDoc: Record<string, unknown>,
    name: string
  ) => {
    const isYaml = format === "yaml"
    let data: string
    try {
      data = isYaml
        ? yaml.dump(openAPIDoc)
        : JSON.stringify(openAPIDoc, null, 2)
    } catch {
      toast.error(t("error.something_went_wrong"))
      return
    }
    const contentType = isYaml ? "application/x-yaml" : "application/json"
    const extension = isYaml ? "yaml" : "json"

    // `saveFileWithDialog` returns a discriminated SaveFileResponse and does
    // not throw — checking `result.type` is the only correct way to know if
    // the user actually saved or cancelled.
    const result = await platform.kernelIO.saveFileWithDialog({
      data,
      contentType,
      suggestedFilename: `${name}-openapi.${extension}`,
      filters: [
        {
          name: `OpenAPI ${extension.toUpperCase()} file`,
          extensions: [extension],
        },
      ],
    })

    if (result.type === "saved" || result.type === "unknown") {
      toast.success(t("state.download_started").toString())
      platform.analytics?.logEvent({
        type: "HOPP_EXPORT_COLLECTION",
        exporter: "openapi",
        platform: "rest",
      })
    }
  }

  exportLoading.value = true

  if (collectionsType.value.type === "my-collections") {
    try {
      // Chooser modal warns about lossiness upfront; per-export warnings would
      // be redundant.
      const { doc: openAPIDoc } = hoppCollectionToOpenAPI(
        collection as HoppCollection
      )
      const name = (collection as HoppCollection).name
      await saveOpenAPIDoc(openAPIDoc, name)
    } catch {
      toast.error(t("error.something_went_wrong"))
    } finally {
      if (thisGeneration === exportGeneration) closeExportModal()
    }
  } else {
    if (!collection.id) {
      closeExportModal()
      return
    }
    const teamID = collectionsType.value.selectedTeam?.teamID
    if (!teamID) {
      closeExportModal()
      return
    }

    try {
      const result = await getTeamCollectionObject(teamID, collection.id)
      if (E.isLeft(result)) {
        const errMsg =
          typeof result.left === "string"
            ? result.left
            : getErrorMessage(result.left)
        toast.error(`${errMsg}`)
        return
      }
      const hoppColl = result.right
      const { doc: openAPIDoc } = hoppCollectionToOpenAPI(hoppColl)
      await saveOpenAPIDoc(openAPIDoc, hoppColl.name)
    } catch {
      toast.error(t("error.something_went_wrong"))
    } finally {
      if (thisGeneration === exportGeneration) closeExportModal()
    }
  }
}

const shareRequest = ({
  request,
}: {
  request: HoppRESTRequest | HoppGQLRequest
}) => {
  if (currentUser.value) {
    // opens the share request modal
    invokeAction("share.request", {
      request,
    })
  } else {
    invokeAction("modals.login.toggle")
  }
}

/**
 * Used to get the current value of a variable
 * It checks if the variable is a secret or not and returns the value accordingly.
 * @param isSecret If the variable is a secret
 * @param varIndex The index of the variable in the collection
 * @param collectionID The ID of the collection
 * @returns The current value of the variable, either from the secret environment or the current environment service
 */
const getCurrentValue = (
  isSecret: boolean,
  varIndex: number,
  collectionID: string
) => {
  if (isSecret) {
    return secretEnvironmentService.getSecretEnvironmentVariable(
      collectionID,
      varIndex
    )?.value
  }
  return currentEnvironmentValueService.getEnvironmentVariable(
    collectionID,
    varIndex
  )?.currentValue
}

/**
 * Restore both `initialValue` and `currentValue` for a secret variable from
 * the local secret store. Both fields are blanked at the wire boundary
 * before the variable is sent to the backend, so when the user reopens the
 * Properties modal we re-populate from `secretEnvironmentService`.
 * Returns null for non-secret variables (callers fall back to existing
 * current-value lookup) or when the slot has no entry in the secret store.
 */
const getSecretValues = (
  isSecret: boolean,
  varIndex: number,
  collectionID: string
): { value: string; initialValue: string } | null => {
  if (!isSecret) return null
  return secretEnvironmentService.getSecretEnvironmentVariableValue(
    collectionID,
    varIndex
  )
}

const editProperties = async (payload: {
  collectionIndex: string
  collection: HoppCollection | TeamCollection
}) => {
  const { collection, collectionIndex } = payload

  const collectionId = collection.id ?? collectionIndex.split("/").pop()

  if (collectionsType.value.type === "my-collections") {
    const isValidToken = await handleTokenValidation()
    if (!isValidToken) return
    const parentIndex = collectionIndex.split("/").slice(0, -1).join("/") // remove last folder to get parent folder

    let inheritedProperties: HoppInheritedProperty = {
      auth: {
        parentID: "",
        parentName: "",
        inheritedAuth: {
          authType: "inherit",
          authActive: true,
        },
      },
      headers: [],
      variables: [],
      scripts: [],
    }

    if (parentIndex) {
      inheritedProperties = cascadeParentCollectionForProperties(
        parentIndex,
        "rest"
      )
    }

    const storeID = (collection as HoppCollection)._ref_id ?? collectionId!

    const collectionVariables = pipe(
      (collection as HoppCollection).variables ?? [],
      A.mapWithIndex((index, e) => {
        const stored = getSecretValues(e.secret, index, storeID)
        return {
          ...e,
          currentValue:
            stored?.value ??
            getCurrentValue(e.secret, index, storeID) ??
            e.currentValue,
          initialValue: stored?.initialValue ?? e.initialValue,
        }
      })
    )

    editingProperties.value = {
      collection: {
        ...collection,
        variables: collectionVariables,
      } as Partial<HoppCollection>,
      isRootCollection: isAlreadyInRoot(collectionIndex),
      path: collectionIndex,
      inheritedProperties,
      // Persist the exact key secrets/current values were read under, so the
      // properties modal resolves them without re-deriving (and diverging from)
      // this keying.
      collectionStoreKey: storeID,
    }
  } else {
    const parentIndex = collectionIndex.split("/").slice(0, -1).join("/") // remove last folder to get parent folder

    const data = (collection as TeamCollection).data
      ? JSON.parse((collection as TeamCollection).data ?? "")
      : null

    let inheritedProperties = undefined
    let coll = {
      id: collection.id,
      name: (collection as TeamCollection).title,
      auth: {
        authType: "inherit",
        authActive: true,
      } as HoppRESTAuth,
      headers: [] as HoppRESTHeaders,
      variables: [] as HoppCollectionVariable[],
      description: null as string | null,
      folders: null,
      requests: null,
      preRequestScript: "",
      testScript: "",
    }

    if (parentIndex) {
      const { auth, headers, variables, scripts } =
        teamCollectionService.cascadeParentCollectionForProperties(parentIndex)

      inheritedProperties = {
        auth,
        headers,
        variables,
        scripts,
      }
    }

    if (data) {
      const collectionVariables = pipe(
        (data.variables ?? []) as HoppCollectionVariable[],
        A.mapWithIndex((index, e) => {
          const stored = getSecretValues(e.secret, index, collectionId!)
          return {
            ...e,
            currentValue:
              stored?.value ??
              getCurrentValue(e.secret, index, collectionId!) ??
              e.currentValue,
            initialValue: stored?.initialValue ?? e.initialValue,
          }
        })
      )

      const collectionData: CollectionDataProps = {
        auth: data.auth,
        headers: data.headers,
        variables: collectionVariables,
        description: data.description,
        preRequestScript: data.preRequestScript ?? "",
        testScript: data.testScript ?? "",
      }

      coll = {
        ...coll,
        ...collectionData,
      }
    }

    editingProperties.value = {
      collection: coll as unknown as Partial<HoppCollection>,
      isRootCollection: isAlreadyInRoot(collectionIndex),
      path: collectionIndex,
      inheritedProperties,
      // Team collections are keyed by `id` (mirrors the save-side keying).
      collectionStoreKey: collectionId ?? "",
    }
  }

  displayModalEditProperties(true)
}

const setCollectionProperties = (newCollection: {
  collection: Partial<HoppCollection> | null
  isRootCollection: boolean
  path: string
}) => {
  const { collection, path, isRootCollection } = newCollection

  if (!collection) return

  // We default to using collection.id but during the callback to our application, collection.id is not being preserved.
  // Since path is being preserved, we extract the collectionId from path instead
  const collectionId = collection.id ?? path.split("/").pop()

  //setting current value and secret values to of collection variables
  if (collection.variables) {
    const filteredVariables = pipe(
      collection.variables,
      A.filterMap(
        flow(
          O.fromPredicate((e) => e.key !== ""),
          O.map((e) => e)
        )
      )
    )

    const secretVariables = pipe(
      filteredVariables,
      A.filterMapWithIndex((i, e) =>
        e.secret
          ? O.some({
              key: e.key,
              value: e.currentValue,
              initialValue: e.initialValue,
              varIndex: i,
            })
          : O.none
      )
    )

    const nonSecretVariables = pipe(
      filteredVariables,
      A.filterMapWithIndex((i, e) =>
        !e.secret
          ? O.some({
              key: e.key,
              currentValue: e.currentValue,
              varIndex: i,
              isSecret: e.secret ?? false,
            })
          : O.none
      )
    )

    // Mirror the read-side keying in `editProperties`.
    const storeKey =
      collectionsType.value.type === "team-collections"
        ? collectionId!
        : (collection._ref_id ?? collectionId!)

    secretEnvironmentService.addSecretEnvironment(storeKey, secretVariables)

    currentEnvironmentValueService.addEnvironment(storeKey, nonSecretVariables)

    collection.variables = stripClientLocalValuesForWire(filteredVariables)
  }

  if (collectionsType.value.type === "my-collections") {
    if (isRootCollection) {
      editRESTCollection(parseInt(path), collection)
    } else {
      editRESTFolder(path, collection)
    }

    nextTick(() => {
      updateInheritedPropertiesForAffectedRequests(path, "rest")
    })
    toast.success(t("collection.properties_updated"))
  } else if (hasTeamWriteAccess.value && collectionId) {
    const data: CollectionDataProps = {
      auth: collection.auth ?? {
        authType: "inherit",
        authActive: true,
      },
      headers: collection.headers ?? [],
      variables: collection.variables ?? [],
      description: collection.description ?? null,
      preRequestScript: collection.preRequestScript ?? "",
      testScript: collection.testScript ?? "",
    }

    // Mark as loading BEFORE triggering async update to avoid race conditions and push the collectionId to the loading array
    if (
      !teamCollectionService.loadingCollections.value.includes(collectionId)
    ) {
      teamCollectionService.loadingCollections.value.push(collectionId)
    }

    pipe(
      updateTeamCollection(collectionId, data, undefined),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
        },
        () => {
          toast.success(t("collection.properties_updated"))

          // The team collection service needs to know the path of the collection that was updated
          teamCollectionService.pendingTeamCollectionPath.value = path
        }
      )
    )()
  }

  displayModalEditProperties(false)
}

const runCollectionHandler = (
  payload: CollectionRunnerData & {
    path?: string
  }
) => {
  if (payload.path && collectionsType.value.type === "team-collections") {
    const inheritedProperties =
      teamCollectionService.cascadeParentCollectionForProperties(payload.path)

    if (inheritedProperties) {
      collectionRunnerData.value = {
        type: "team-collections",
        collectionID: payload.collectionID,
        inheritedProperties: inheritedProperties,
      }
    }
  } else {
    collectionRunnerData.value = {
      type: "my-collections",
      collectionID: payload.collectionID,
    }
  }
  showCollectionsRunnerModal.value = true
}

const sortCollections = (payload: {
  collectionID: string | null
  sortOrder: "asc" | "desc"
  collectionRefID: string
}) => {
  const { collectionID, sortOrder, collectionRefID } = payload

  if (collectionsType.value.type === "my-collections") {
    const collectionIndex = collectionID ? parseInt(collectionID) : null

    if (isAlreadyInRoot(collectionID)) {
      sortRESTCollection(collectionIndex, sortOrder)
      toast.success(t("collection.sorted"))
    } else {
      if (!collectionID) return

      sortRESTFolder(collectionID, sortOrder)
      toast.success(t("folder.sorted"))
    }
  } else if (hasTeamWriteAccess.value) {
    pipe(
      sortTeamCollections(
        collectionsType.value.selectedTeam.teamID,
        collectionID,
        sortOrder === "asc" ? SortOptions.TitleAsc : SortOptions.TitleDesc
      ),
      TE.match(
        (err: GQLError<string>) => {
          toast.error(`${getErrorMessage(err)}`)
        },
        () => {
          toast.success(t("collection.sorted"))
        }
      )
    )()
  }

  // Set the sort option in the service to persist the sort option
  // when the user navigates away and comes back
  currentSortValuesService.setSortOption(collectionRefID, {
    sortBy: "name",
    sortOrder,
  })
}

const openDocumentation = ({
  pathOrID,
  collection,
}: {
  pathOrID: string
  collection: HoppCollection | TeamCollection
}) => {
  editingCollectionPath.value = pathOrID
  editingCollection.value = collection
  editingCollectionIsTeam.value =
    collectionsType.value.type === "team-collections"
  editingCollectionID.value =
    collectionsType.value.type === "team-collections"
      ? (collection.id ?? null)
      : ((collection as HoppCollection).id ??
        (collection as HoppCollection)._ref_id ??
        null)

  displayModalDocumentation(true)
}

const openRequestDocumentation = ({
  folderPath,
  requestIndex,
  request,
}: {
  folderPath: string
  requestIndex: string
  request: HoppRESTRequest
}) => {
  editingRequest.value = request
  editingFolderPath.value = folderPath
  editingRequestIndex.value = parseInt(requestIndex)
  editingRequestID.value = requestIndex
  editingCollectionID.value = folderPath.split("/").at(-1) ?? null
  editingCollectionIsTeam.value =
    collectionsType.value.type === "team-collections"

  displayModalDocumentation(true)
}

const resolveConfirmModal = (title: string | null) => {
  if (title === `${t("confirm.remove_collection")}`) onRemoveCollection()
  else if (title === `${t("confirm.remove_request")}`) onRemoveRequest()
  else if (title === `${t("confirm.remove_folder")}`) onRemoveFolder()
  else if (title === `${t("confirm.remove_response")}`) onRemoveResponse()
  else {
    console.error(
      `Confirm modal title ${title} is not handled by the component`
    )
    toast.error(t("error.something_went_wrong"))
    displayConfirmModal(false)
  }
}

const resetSelectedData = () => {
  editingCollection.value = null
  editingCollectionIndex.value = null
  editingCollectionRefID.value = undefined
  editingCollectionIdentityCount.value = 0
  editingCollectionID.value = null
  editingFolder.value = null
  editingFolderPath.value = null
  editingRequest.value = null
  editingRequestIndex.value = null
  editingRequestID.value = null
  confirmModalTitle.value = null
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
    case "bug/team_coll/no_coll_id":
    case "team_req/invalid_target_id":
      return t("team.invalid_coll_id")
    case "team/not_required_role":
      return t("profile.no_permission")
    case "team_req/not_required_role":
      return t("profile.no_permission")
    case "Forbidden resource":
      return t("profile.no_permission")
    case "team_req/not_found":
      return t("team.no_request_found")
    case "bug/team_req/no_req_id":
      return t("team.no_request_found")
    case "team/collection_is_parent_coll":
      return t("team.parent_coll_move")
    case "team/target_and_destination_collection_are_same":
      return t("team.same_target_destination")
    case "team/target_collection_is_already_root_collection":
      return t("collection.invalid_root_move")
    case "team_req/requests_not_from_same_collection":
      return t("request.different_collection")
    case "team/team_collections_have_different_parents":
    case "team_coll/not_same_parent":
      return t("collection.different_parent")
    case "team/legacy_workspace_blocked":
      return t("team.legacy_workspace_blocked")
    case "legacy_workspace/migration_in_progress":
      return t("team.migration_in_progress")
    default:
      return t("error.something_went_wrong")
  }
}

defineActionHandler("collection.new", () => {
  displayModalAdd(true)
})
defineActionHandler("modals.collection.import", () => {
  displayModalImportExport(true)
})
</script>
