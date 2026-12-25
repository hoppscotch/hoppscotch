/* eslint-disable no-restricted-globals, no-restricted-syntax */

import * as E from "fp-ts/Either"
import { z } from "zod"

import { Service } from "dioc"
import { StorageLike, watchDebounced } from "@vueuse/core"
import { assign, clone, isEmpty, cloneDeep, isEqual } from "lodash-es"

import {
  GlobalEnvironmentVariable,
  translateToNewCollection,
} from "@hoppscotch/data"

import { StoreError } from "@hoppscotch/kernel"

import { Store } from "~/kernel/store"
import { diag } from "~/kernel/log"
import { GQLTabService } from "~/services/tab/graphql"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import {
  SecretEnvironmentService,
  SecretVariable,
} from "../secret-environment.service"

import { useToast } from "~/composables/toast"

import {
  cascadeParentCollectionForProperties,
  graphqlCollectionStore,
  restCollectionStore,
  setGraphqlCollections,
  setRESTCollections,
} from "../../newstore/collections"

import {
  addGlobalEnvVariable,
  environments$,
  globalEnv$,
  replaceEnvironments,
  selectedEnvironmentIndex$,
  setGlobalEnvVariables,
  setSelectedEnvironmentIndex,
} from "../../newstore/environments"

import {
  graphqlHistoryStore,
  restHistoryStore,
  setGraphqlHistoryEntries,
  setRESTHistoryEntries,
  translateToNewGQLHistory,
  translateToNewRESTHistory,
} from "../../newstore/history"

import { bulkApplyLocalState, localStateStore } from "../../newstore/localstate"

import {
  HoppAccentColor,
  HoppBgColor,
  applySetting,
  bulkApplySettings,
  getDefaultSettings,
  performSettingsDataMigrations,
  settingsStore,
} from "../../newstore/settings"

import { MQTTRequest$, setMQTTRequest } from "../../newstore/MQTTSession"
import { SSERequest$, setSSERequest } from "../../newstore/SSESession"
import { SIORequest$, setSIORequest } from "../../newstore/SocketIOSession"
import { WSRequest$, setWSRequest } from "../../newstore/WebSocketSession"

import {
  CURRENT_ENVIRONMENT_VALUE_SCHEMA,
  CURRENT_SORT_VALUES_SCHEMA,
  ENVIRONMENTS_SCHEMA,
  GLOBAL_ENVIRONMENT_SCHEMA,
  GQL_COLLECTION_SCHEMA,
  GQL_HISTORY_ENTRY_SCHEMA,
  GQL_TAB_STATE_SCHEMA,
  LOCAL_STATE_SCHEMA,
  MQTT_REQUEST_SCHEMA,
  NUXT_COLOR_MODE_SCHEMA,
  REST_COLLECTION_SCHEMA,
  REST_HISTORY_ENTRY_SCHEMA,
  WORKSPACE_TABS_STATE_SCHEMA,
  SECRET_ENVIRONMENT_VARIABLE_SCHEMA,
  SELECTED_ENV_INDEX_SCHEMA,
  SETTINGS_SCHEMA,
  SOCKET_IO_REQUEST_SCHEMA,
  SSE_REQUEST_SCHEMA,
  THEME_COLOR_SCHEMA,
  VUEX_SCHEMA,
  WEBSOCKET_REQUEST_SCHEMA,
} from "./validation-schemas"
import { PersistableTabState } from "../tab"
import { HoppTabDocument } from "~/helpers/tab/document"
import { HoppGQLDocument } from "~/helpers/graphql/document"
import {
  CurrentValueService,
  Variable,
} from "../current-environment-value.service"
import { fixBrokenRequestVersion } from "~/helpers/fixBrokenRequestVersion"
import { fixBrokenEnvironmentVersion } from "~/helpers/fixBrokenEnvironmentVersion"
import {
  CurrentSortOption,
  CurrentSortValuesService,
} from "../current-sort.service"

export const STORE_NAMESPACE = "persistence.v1"

export const STORE_KEYS = {
  VUEX: "vuex",
  SETTINGS: "settings",
  LOCAL_STATE: "localState",
  REST_HISTORY: "restHistory",
  GQL_HISTORY: "gqlHistory",
  REST_COLLECTIONS: "restCollections",
  GQL_COLLECTIONS: "gqlCollections",
  ENVIRONMENTS: "environments",
  SELECTED_ENV: "selectedEnv",
  WEBSOCKET: "websocket",
  SOCKETIO: "socketio",
  SSE: "sse",
  MQTT: "mqtt",
  GLOBAL_ENV: "globalEnv",
  REST_TABS: "restTabs",
  GQL_TABS: "gqlTabs",
  SECRET_ENVIRONMENTS: "secretEnvironments",
  CURRENT_ENVIRONMENT_VALUE: "currentEnvironmentValue",
  CURRENT_SORT_VALUES: "currentSortValues",
  SCHEMA_VERSION: "schema_version",
  LOGIN_STATE: "login_state",
  EMAIL_FOR_SIGN_IN: "emailForSignIn",
} as const

interface Migration {
  version: number
  migrate: () => Promise<void>
}

const migrations: Migration[] = [
  {
    version: 1,
    migrate: async () => {
      const keyMappings = {
        settings: STORE_KEYS.SETTINGS,
        collections: STORE_KEYS.REST_COLLECTIONS,
        collectionsGraphql: STORE_KEYS.GQL_COLLECTIONS,
        environments: STORE_KEYS.ENVIRONMENTS,
        history: STORE_KEYS.REST_HISTORY,
        graphqlHistory: STORE_KEYS.GQL_HISTORY,
        WebsocketRequest: STORE_KEYS.WEBSOCKET,
        SocketIORequest: STORE_KEYS.SOCKETIO,
        SSERequest: STORE_KEYS.SSE,
        MQTTRequest: STORE_KEYS.MQTT,
        globalEnv: STORE_KEYS.GLOBAL_ENV,
        restTabState: STORE_KEYS.REST_TABS,
        gqlTabState: STORE_KEYS.GQL_TABS,
        secretEnvironments: STORE_KEYS.SECRET_ENVIRONMENTS,
      }

      for (const [oldKey, newKey] of Object.entries(keyMappings)) {
        const data = localStorage.getItem(oldKey)
        if (data) {
          try {
            await Store.set(STORE_NAMESPACE, newKey, JSON.parse(data))
            localStorage.removeItem(oldKey)
          } catch (err) {
            console.error(err)
            console.error(
              `Failed parsing persisted ${oldKey}:`,
              JSON.stringify(data)
            )
          }
        }
      }
    },
  },
  {
    // Coerce gqlHistory entries with non-string `response` to string,
    // backing up originals at `${GQL_HISTORY}-pre-v2-backup`.
    version: 2,
    migrate: async () => {
      const result = await Store.get<unknown>(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_HISTORY
      )

      if (!E.isRight(result) || !Array.isArray(result.right)) return

      const entries = result.right
      // Only target entries with own `response` field that's non-string;
      // unrelated schema mismatches still go through the Zod-fail backup.
      const needsRepair = entries.some(
        (entry) =>
          typeof entry === "object" &&
          entry !== null &&
          Object.prototype.hasOwnProperty.call(entry, "response") &&
          typeof (entry as { response?: unknown }).response !== "string"
      )

      if (!needsRepair) return

      // Throw on backup or repair write failure so `runMigrations` can
      // skip the schema_version bump and retry on the next launch. The
      // alternative — log-and-continue — would mark the migration done
      // while leaving poisoned data in place, with no future retry path.
      const backupResult = await Store.set(
        STORE_NAMESPACE,
        `${STORE_KEYS.GQL_HISTORY}-pre-v2-backup`,
        entries
      )
      if (E.isLeft(backupResult)) {
        throw new Error(
          `[v2 migration] failed to write pre-v2 backup: ${backupResult.left.kind}: ${backupResult.left.message}`
        )
      }

      const repaired = entries.map((entry) => {
        if (typeof entry !== "object" || entry === null) return entry
        const e = entry as Record<string, unknown>
        if (
          !Object.prototype.hasOwnProperty.call(e, "response") ||
          typeof e.response === "string"
        ) {
          return e
        }
        // Use JSON.stringify(e.response) directly so a `null` payload
        // serializes to the string `"null"` rather than `'""'`. Either
        // form satisfies the `response: z.string()` schema, but `"null"`
        // preserves the original semantic of an empty payload (e.g. a
        // subscription that produced no data) and avoids re-stringifying
        // on the next sync write.
        return { ...e, response: JSON.stringify(e.response) }
      })

      const repairResult = await Store.set(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_HISTORY,
        repaired
      )
      if (E.isLeft(repairResult)) {
        throw new Error(
          `[v2 migration] failed to write repaired ${STORE_KEYS.GQL_HISTORY}: ${repairResult.left.kind}: ${repairResult.left.message}`
        )
      }
    },
  },
]

type CollectionRequestLocation = {
  folderPath: string
  requestIndex: number
  request: unknown
}

const getRequestIdentity = (request: unknown): string | undefined => {
  if (!request || typeof request !== "object") return undefined
  const candidate = request as { _ref_id?: unknown; id?: unknown }
  if (typeof candidate._ref_id === "string" && candidate._ref_id.length > 0) {
    return candidate._ref_id
  }
  if (typeof candidate.id === "string" && candidate.id.length > 0) {
    return candidate.id
  }
  return undefined
}

type CollectionRequestIndex = {
  byIdentity: Map<string, CollectionRequestLocation[]>
  all: CollectionRequestLocation[]
}

const indexCollectionRequests = (
  collections: readonly unknown[]
): CollectionRequestIndex => {
  const byIdentity = new Map<string, CollectionRequestLocation[]>()
  const all: CollectionRequestLocation[] = []

  const visit = (nodes: readonly unknown[], pathPrefix: number[]) => {
    nodes.forEach((node, index) => {
      if (!node || typeof node !== "object") return
      const collection = node as { requests?: unknown; folders?: unknown }
      const folderPath = [...pathPrefix, index].join("/")
      const requests = Array.isArray(collection.requests)
        ? collection.requests
        : []

      requests.forEach((request, requestIndex) => {
        const location = { folderPath, requestIndex, request }
        all.push(location)
        const identity = getRequestIdentity(request)
        if (!identity) return
        const existing = byIdentity.get(identity)
        if (existing) existing.push(location)
        else byIdentity.set(identity, [location])
      })

      if (Array.isArray(collection.folders)) {
        visit(collection.folders, [...pathPrefix, index])
      }
    })
  }

  visit(collections, [])
  return { byIdentity, all }
}

const stripRequestIdentity = (request: unknown) => {
  if (!request || typeof request !== "object") return request
  const {
    _ref_id: _refId,
    id: _id,
    ...rest
  } = request as Record<string, unknown>
  return rest
}

const resolveRequestLocation = ({
  previousIndex,
  nextIndex,
  identity,
  previousLocation,
  previousRequest,
}: {
  previousIndex: CollectionRequestIndex
  nextIndex: CollectionRequestIndex
  identity: string
  previousLocation: { folderPath: string; requestIndex?: number }
  previousRequest: unknown
}): CollectionRequestLocation | undefined => {
  const candidates = nextIndex.byIdentity.get(identity) ?? []
  if (candidates.length === 0) {
    // Legacy collections may be reparsed without persisted request IDs, which
    // generates fresh IDs on every tab. Fall back to the request content across
    // all stored requests so an unchanged request keeps its save target.
    if (!previousRequest) return undefined
    const previousContent = stripRequestIdentity(previousRequest)
    const contentMatches = nextIndex.all.filter((candidate) => {
      const candidateIdentity = getRequestIdentity(candidate.request)
      // A candidate that already had an identity in the previous tree was a
      // different request (for example a copy in a duplicated collection),
      // not a reparsed version of the request this tab was editing.
      if (
        candidateIdentity &&
        previousIndex.byIdentity.has(candidateIdentity)
      ) {
        return false
      }
      return isEqual(stripRequestIdentity(candidate.request), previousContent)
    })
    if (contentMatches.length === 1) return contentMatches[0]
    return contentMatches.find(
      (candidate) =>
        candidate.folderPath === previousLocation.folderPath &&
        candidate.requestIndex === previousLocation.requestIndex
    )
  }

  const oldOccurrences = previousIndex.byIdentity.get(identity) ?? []
  if (candidates.length === 1) {
    const [sole] = candidates
    if (oldOccurrences.length <= 1) return sole
    return previousRequest &&
      isEqual(
        stripRequestIdentity(previousRequest),
        stripRequestIdentity(sole.request)
      )
      ? sole
      : undefined
  }

  const previousContent = previousRequest
    ? stripRequestIdentity(previousRequest)
    : undefined
  const contentMatches = previousContent
    ? candidates.filter((candidate) =>
        isEqual(stripRequestIdentity(candidate.request), previousContent)
      )
    : []

  if (contentMatches.length === 1) return contentMatches[0]

  const sameLocation = candidates.find(
    (candidate) =>
      candidate.folderPath === previousLocation.folderPath &&
      candidate.requestIndex === previousLocation.requestIndex
  )
  if (
    sameLocation &&
    (contentMatches.length === 0 || contentMatches.includes(sameLocation))
  ) {
    return sameLocation
  }

  return undefined
}

const findRequestAtCollectionLocation = (
  collections: readonly unknown[],
  location: { folderPath?: unknown; requestIndex?: unknown }
): unknown => {
  if (
    typeof location.folderPath !== "string" ||
    !/^\d+(\/\d+)*$/.test(location.folderPath)
  ) {
    return undefined
  }
  if (
    typeof location.requestIndex !== "number" ||
    !Number.isInteger(location.requestIndex) ||
    location.requestIndex < 0
  ) {
    return undefined
  }

  let nodes: unknown = collections
  let collection: unknown = undefined
  for (const segment of location.folderPath.split("/")) {
    if (!Array.isArray(nodes)) return undefined
    collection = nodes[Number(segment)]
    if (!collection || typeof collection !== "object") return undefined
    nodes = (collection as { folders?: unknown }).folders
  }

  if (!collection || typeof collection !== "object") return undefined
  const requests = (collection as { requests?: unknown }).requests
  if (!Array.isArray(requests)) return undefined
  return requests[location.requestIndex]
}

/**
 * Service that manages persistence of app state using the kernel store
 */
export class PersistenceService extends Service {
  public static readonly ID = "PERSISTENCE_SERVICE"

  // TODO: Consider swapping this with platform dependent `StoreLike` impl
  public hoppLocalConfigStorage: StorageLike = localStorage

  private readonly workspaceTabsService = this.bind(WorkspaceTabsService)
  private readonly gqlTabService = this.bind(GQLTabService)
  private readonly reconciledRequestIdentities = new WeakMap<object, string>()
  private readonly secretEnvironmentService = this.bind(
    SecretEnvironmentService
  )
  private readonly currentEnvironmentValueService =
    this.bind(CurrentValueService)

  private readonly currentSortValuesService = this.bind(
    CurrentSortValuesService
  )

  private showErrorToast(key: string) {
    const toast = useToast()
    toast.error(
      `Schema validation failed for ${STORE_NAMESPACE}:${key}. A backup has been created with suffix '-backup'`
    )
  }

  async init(): Promise<E.Either<StoreError, void>> {
    diag(
      "persistence",
      "PersistenceService.init() called, about to Store.init()"
    )
    const initResult = await Store.init()
    if (E.isLeft(initResult)) {
      diag(
        "persistence",
        "PersistenceService Store.init() FAILED:",
        initResult.left
      )
      console.error(
        "[PersistenceService] Failed to initialize store:",
        initResult.left
      )
      return initResult
    }
    diag("persistence", "PersistenceService Store.init() succeeded")
    return initResult
  }

  private async runMigrations() {
    const versionResult = await Store.get<string>(
      STORE_NAMESPACE,
      STORE_KEYS.SCHEMA_VERSION
    )
    const perhapsVersion = E.isRight(versionResult) ? versionResult.right : "0"
    const currentVersion = perhapsVersion ?? "0"
    const targetVersion = "2"

    if (currentVersion !== targetVersion) {
      try {
        for (const migration of migrations) {
          if (migration.version > parseInt(currentVersion)) {
            await migration.migrate()
          }
        }
      } catch (err) {
        // A migration that throws (e.g. v2 repair on a degraded store)
        // aborts the schema_version bump so the next launch retries
        // from the same currentVersion rather than recording an
        // incomplete migration as done.
        console.error(
          "[persistence] migration failed; schema_version not advanced:",
          err
        )
        return
      }

      await Store.set(STORE_NAMESPACE, STORE_KEYS.SCHEMA_VERSION, targetVersion)
    }
  }

  /**
   * Private method to migrate settings from older versions
   */
  private async checkAndMigrateOldSettings() {
    const oldSelectedEnvIndex = window.localStorage.getItem("selectedEnvIndex")
    if (oldSelectedEnvIndex) {
      if (oldSelectedEnvIndex === "-1") {
        await Store.set(STORE_NAMESPACE, STORE_KEYS.SELECTED_ENV, {
          type: "NO_ENV_SELECTED" as const,
        })
      } else if (Number(oldSelectedEnvIndex) >= 0) {
        await Store.set(STORE_NAMESPACE, STORE_KEYS.SELECTED_ENV, {
          type: "MY_ENV" as const,
          index: parseInt(oldSelectedEnvIndex),
        })
      }
      window.localStorage.removeItem("selectedEnvIndex")
    }

    const vuexKey = "vuex"
    const vuexData = JSON.parse(window.localStorage.getItem(vuexKey) || "{}")

    if (!isEmpty(vuexData)) {
      const result = VUEX_SCHEMA.safeParse(vuexData)
      if (result.success) {
        const { postwoman } = result.data
        if (!isEmpty(postwoman?.settings)) {
          const settingsData = assign(
            clone(getDefaultSettings()),
            postwoman.settings
          )
          await Store.set(STORE_NAMESPACE, STORE_KEYS.SETTINGS, settingsData)
          delete postwoman.settings
        }
        if (postwoman?.collections) {
          await Store.set(
            STORE_NAMESPACE,
            STORE_KEYS.REST_COLLECTIONS,
            postwoman.collections
          )
          delete postwoman.collections
        }
        if (postwoman?.collectionsGraphql) {
          await Store.set(
            STORE_NAMESPACE,
            STORE_KEYS.GQL_COLLECTIONS,
            postwoman.collectionsGraphql
          )
          delete postwoman.collectionsGraphql
        }
        if (postwoman?.environments) {
          await Store.set(
            STORE_NAMESPACE,
            STORE_KEYS.ENVIRONMENTS,
            postwoman.environments
          )
          delete postwoman.environments
        }
      } else {
        this.showErrorToast(vuexKey)
        window.localStorage.setItem(
          `${vuexKey}-backup`,
          JSON.stringify(vuexData)
        )
      }
      window.localStorage.removeItem(vuexKey)
    }

    // Handle old theme color
    const themeColorKey = "THEME_COLOR"
    const themeColor = window.localStorage.getItem(themeColorKey)
    if (themeColor) {
      const result = THEME_COLOR_SCHEMA.safeParse(themeColor)
      if (result.success) {
        applySetting("THEME_COLOR", result.data as HoppAccentColor)
      } else {
        this.showErrorToast(themeColorKey)
        window.localStorage.setItem(`${themeColorKey}-backup`, themeColor)
      }
      window.localStorage.removeItem(themeColorKey)
    }

    // Handle old color mode
    const nuxtColorModeKey = "nuxt-color-mode"
    const nuxtColorMode = window.localStorage.getItem(nuxtColorModeKey)
    if (nuxtColorMode) {
      const result = NUXT_COLOR_MODE_SCHEMA.safeParse(nuxtColorMode)
      if (result.success) {
        applySetting("BG_COLOR", result.data as HoppBgColor)
      } else {
        this.showErrorToast(nuxtColorModeKey)
        window.localStorage.setItem(`${nuxtColorModeKey}-backup`, nuxtColorMode)
      }
      window.localStorage.removeItem(nuxtColorModeKey)
    }
  }

  private async setupLocalStatePersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.LOCAL_STATE
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right ?? {}
        const result = LOCAL_STATE_SCHEMA.safeParse(data)

        if (result.success) {
          bulkApplyLocalState(result.data)
        } else {
          this.showErrorToast(STORE_KEYS.LOCAL_STATE)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.LOCAL_STATE}-backup`,
            data
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted LOCAL_STATE:`, loadResult)
    }

    localStateStore.subject$.subscribe(async (state) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.LOCAL_STATE, state)
    })
  }

  private async setupSettingsPersistence() {
    diag(
      "persistence",
      "setupSettingsPersistence() loading settings from store"
    )
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.SETTINGS
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right ?? getDefaultSettings()
        diag(
          "persistence",
          "settings loaded, BG_COLOR:",
          data?.BG_COLOR,
          "THEME_COLOR:",
          data?.THEME_COLOR
        )
        diag(
          "persistence",
          "settings keys:",
          data ? Object.keys(data).join(", ") : "(null/default)"
        )
        const result = SETTINGS_SCHEMA.safeParse(data)

        if (result.success) {
          const migratedSettings = performSettingsDataMigrations(result.data)
          diag(
            "persistence",
            "settings migrated, BG_COLOR:",
            migratedSettings?.BG_COLOR,
            "THEME_COLOR:",
            migratedSettings?.THEME_COLOR
          )
          bulkApplySettings(migratedSettings)
          diag("persistence", "settings applied via bulkApplySettings")
        } else {
          diag(
            "persistence",
            "settings schema validation FAILED:",
            result.error?.message
          )
          this.showErrorToast(STORE_KEYS.SETTINGS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.SETTINGS}-backup`,
            data
          )
        }
      } else {
        diag(
          "persistence",
          "settings load returned Left (error):",
          loadResult.left
        )
      }
    } catch (_e) {
      diag("persistence", "settings parse error:", String(_e))
      console.error(`Failed parsing persisted SETTINGS:`, loadResult)
    }

    settingsStore.subject$.subscribe(async (settings) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.SETTINGS, settings)
    })
  }

  private async setupRESTHistoryPersistence() {
    const restLoadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.REST_HISTORY
    )

    try {
      if (E.isRight(restLoadResult)) {
        const data = restLoadResult.right ?? []
        const result = z.array(REST_HISTORY_ENTRY_SCHEMA).safeParse(data)

        if (result.success) {
          const translatedData = result.data.map(translateToNewRESTHistory)
          setRESTHistoryEntries(translatedData)
        } else {
          console.error(
            `Failed parsing persisted REST_HISTORY:`,
            result.error.message
          )
          this.showErrorToast(STORE_KEYS.REST_HISTORY)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.REST_HISTORY}-backup`,
            data
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted REST_HISTORY:`, restLoadResult)
    }

    restHistoryStore.subject$.subscribe(async ({ state }) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_HISTORY, state)
    })
  }

  private async setupGQLHistoryPersistence() {
    const gqlLoadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.GQL_HISTORY
    )

    try {
      if (E.isRight(gqlLoadResult)) {
        const data = gqlLoadResult.right ?? []
        const result = z.array(GQL_HISTORY_ENTRY_SCHEMA).safeParse(data)

        if (result.success) {
          const translatedData = result.data.map(translateToNewGQLHistory)
          setGraphqlHistoryEntries(translatedData)
        } else {
          this.showErrorToast(STORE_KEYS.GQL_HISTORY)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.GQL_HISTORY}-backup`,
            data
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted GQL_HISTORY:`, gqlLoadResult)
    }

    graphqlHistoryStore.subject$.subscribe(async ({ state }) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_HISTORY, state)
    })
  }

  private async setupRESTCollectionsPersistence() {
    diag(
      "persistence",
      "setupRESTCollectionsPersistence() loading REST collections"
    )
    const restLoadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.REST_COLLECTIONS
    )

    try {
      if (E.isRight(restLoadResult)) {
        const data = restLoadResult.right ?? []
        diag(
          "persistence",
          "REST collections loaded, count:",
          Array.isArray(data) ? data.length : "(not array)",
          "first name:",
          Array.isArray(data) && data[0]?.name ? data[0].name : "(none)"
        )
        const result = z.array(REST_COLLECTION_SCHEMA).safeParse(data)

        if (result.success) {
          const translatedData = result.data.map(translateToNewCollection)
          diag(
            "persistence",
            "REST collections translated, count:",
            translatedData.length
          )
          setRESTCollections(translatedData)
        } else {
          console.error(`Failed with `, result.error.message)
          this.showErrorToast(STORE_KEYS.REST_COLLECTIONS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.REST_COLLECTIONS}-backup`,
            data
          )
          // NOTE: Still loading data to match legacy behavior
          setRESTCollections(data)
        }
      }
    } catch (_e) {
      console.error(
        `Failed parsing persisted REST_COLLECTIONS:`,
        restLoadResult
      )
    }

    let isApplyingExternalCollections = false

    restCollectionStore.subject$.subscribe(async ({ state }) => {
      if (isApplyingExternalCollections) return
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, state)
    })

    this.setupCollectionCrossTabSync({
      key: STORE_KEYS.REST_COLLECTIONS,
      schema: REST_COLLECTION_SCHEMA,
      translate: translateToNewCollection,
      getCurrent: () => restCollectionStore.value.state,
      apply: (collections) => {
        isApplyingExternalCollections = true
        try {
          setRESTCollections(collections)
        } finally {
          isApplyingExternalCollections = false
        }
      },
      onApplied: (previous, next) =>
        this.reconcileWorkspaceCollectionTabs(previous, next),
    })
  }

  private async setupGQLCollectionsPersistence() {
    const gqlLoadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.GQL_COLLECTIONS
    )

    try {
      if (E.isRight(gqlLoadResult)) {
        const data = gqlLoadResult.right ?? []
        const result = z.array(GQL_COLLECTION_SCHEMA).safeParse(data)

        if (result.success) {
          const translatedData = result.data.map(translateToNewCollection)
          setGraphqlCollections(translatedData)
        } else {
          this.showErrorToast(STORE_KEYS.GQL_COLLECTIONS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.GQL_COLLECTIONS}-backup`,
            data
          )
          // NOTE: Still loading data to match legacy behavior
          setGraphqlCollections(data)
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted GQL_COLLECTIONS:`, gqlLoadResult)
    }

    let isApplyingExternalCollections = false

    graphqlCollectionStore.subject$.subscribe(async ({ state }) => {
      if (isApplyingExternalCollections) return
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS, state)
    })

    this.setupCollectionCrossTabSync({
      key: STORE_KEYS.GQL_COLLECTIONS,
      schema: GQL_COLLECTION_SCHEMA,
      translate: translateToNewCollection,
      getCurrent: () => graphqlCollectionStore.value.state,
      apply: (collections) => {
        isApplyingExternalCollections = true
        try {
          setGraphqlCollections(collections)
        } finally {
          isApplyingExternalCollections = false
        }
      },
      onApplied: (previous, next) =>
        this.reconcileLegacyGQLCollectionTabs(previous, next),
    })
  }

  private reconcileWorkspaceCollectionTabs(
    previousCollections: readonly unknown[],
    nextCollections: readonly unknown[]
  ) {
    const previousIndex = indexCollectionRequests(previousCollections)
    const nextIndex = indexCollectionRequests(nextCollections)
    const tabs = this.workspaceTabsService.getTabsRefTo(
      (tab) => tab.document.type !== "test-runner"
    )

    for (const tabRef of tabs) {
      const doc = tabRef.value.document
      if (doc.type === "test-runner") continue

      const saveContext = doc.saveContext
      if (saveContext?.originLocation !== "user-collection") continue

      const isRequestDocument =
        doc.type === "request" || doc.type === "gql-request"
      const previousRequest = findRequestAtCollectionLocation(
        previousCollections,
        saveContext
      )
      const rememberedIdentity = this.reconciledRequestIdentities.get(doc)
      let nextLocation: CollectionRequestLocation | undefined

      if (isRequestDocument) {
        const identity =
          rememberedIdentity ??
          saveContext.requestRefID ??
          getRequestIdentity(doc.request) ??
          getRequestIdentity(previousRequest)
        nextLocation = identity
          ? resolveRequestLocation({
              previousIndex,
              nextIndex,
              identity,
              previousLocation: saveContext,
              previousRequest,
            })
          : undefined
      } else {
        const parentIdentity =
          rememberedIdentity ?? getRequestIdentity(previousRequest)
        nextLocation = parentIdentity
          ? resolveRequestLocation({
              previousIndex,
              nextIndex,
              identity: parentIdentity,
              previousLocation: saveContext,
              previousRequest,
            })
          : undefined
      }

      if (!nextLocation) {
        // Match the removeRequest action: detach the tab so a later save
        // cannot overwrite a different request that shifted into its slot.
        this.reconciledRequestIdentities.delete(doc)
        doc.saveContext = undefined
        doc.isDirty = true
        doc.inheritedProperties = undefined
        if (doc.type === "request" || doc.type === "gql-request") {
          doc.request.responses = {}
        }
        continue
      }

      const nextRequestIdentity = isRequestDocument
        ? getRequestIdentity(nextLocation.request)
        : undefined
      if (isRequestDocument) {
        if (
          nextRequestIdentity &&
          getRequestIdentity(doc.request) !== nextRequestIdentity
        ) {
          // Remember the new identity without mutating doc.request, which
          // would trigger deep watchers and mark a clean tab as dirty.
          this.reconciledRequestIdentities.set(doc, nextRequestIdentity)
        } else {
          this.reconciledRequestIdentities.delete(doc)
        }
      }
      const nextSaveContext = {
        ...saveContext,
        folderPath: nextLocation.folderPath,
        requestIndex: nextLocation.requestIndex,
        ...(nextRequestIdentity ? { requestRefID: nextRequestIdentity } : {}),
      }

      if (!isEqual(doc.saveContext, nextSaveContext)) {
        doc.saveContext = nextSaveContext
      }
      if (doc.inheritedProperties) {
        doc.inheritedProperties = cascadeParentCollectionForProperties(
          nextLocation.folderPath,
          "rest"
        )
      }
    }
  }

  private reconcileLegacyGQLCollectionTabs(
    previousCollections: readonly unknown[],
    nextCollections: readonly unknown[]
  ) {
    const previousIndex = indexCollectionRequests(previousCollections)
    const nextIndex = indexCollectionRequests(nextCollections)
    const tabs = this.gqlTabService.getTabsRefTo(() => true)

    for (const tabRef of tabs) {
      const doc = tabRef.value.document
      const saveContext = doc.saveContext
      if (saveContext?.originLocation !== "user-collection") continue

      const previousRequest = findRequestAtCollectionLocation(
        previousCollections,
        saveContext
      )
      const rememberedIdentity = this.reconciledRequestIdentities.get(doc)
      const identity =
        rememberedIdentity ??
        saveContext.requestRefID ??
        getRequestIdentity(doc.request) ??
        getRequestIdentity(previousRequest)
      const nextLocation = identity
        ? resolveRequestLocation({
            previousIndex,
            nextIndex,
            identity,
            previousLocation: saveContext,
            previousRequest,
          })
        : undefined

      if (!nextLocation) {
        // Match the removeRequest action: detach the tab so a later save
        // cannot overwrite a different request that shifted into its slot.
        this.reconciledRequestIdentities.delete(doc)
        doc.saveContext = undefined
        doc.isDirty = true
        doc.inheritedProperties = undefined
        continue
      }

      const nextRequestIdentity = getRequestIdentity(nextLocation.request)
      if (
        nextRequestIdentity &&
        getRequestIdentity(doc.request) !== nextRequestIdentity
      ) {
        // Remember the new identity without mutating doc.request, which
        // would trigger deep watchers and mark a clean tab as dirty.
        this.reconciledRequestIdentities.set(doc, nextRequestIdentity)
      } else {
        this.reconciledRequestIdentities.delete(doc)
      }

      const nextSaveContext = {
        originLocation: "user-collection" as const,
        folderPath: nextLocation.folderPath,
        requestIndex: nextLocation.requestIndex,
        ...(nextRequestIdentity ? { requestRefID: nextRequestIdentity } : {}),
      }
      if (!isEqual(doc.saveContext, nextSaveContext)) {
        doc.saveContext = nextSaveContext
      }
      if (doc.inheritedProperties) {
        doc.inheritedProperties = cascadeParentCollectionForProperties(
          nextLocation.folderPath,
          "graphql"
        )
      }
    }
  }

  private setupCollectionCrossTabSync<TStored, TCollection>({
    key,
    schema,
    translate,
    getCurrent,
    apply,
    onApplied,
  }: {
    key: string
    schema: z.ZodType<TStored>
    translate: (item: TStored) => TCollection
    getCurrent: () => TCollection[]
    apply: (collections: TCollection[]) => void
    onApplied?: (previous: TCollection[], next: TCollection[]) => void
  }) {
    if (typeof window === "undefined") return

    const storageKey = `${STORE_NAMESPACE}:${key}`

    const applyRemoteCollections = (collections: TCollection[]) => {
      const currentCollections = getCurrent()
      if (isEqual(currentCollections, collections)) return
      apply(collections)
      // Remote trees can reorder or delete requests; re-point open tabs before
      // a later save uses their stale folder/index.
      onApplied?.(currentCollections, collections)
    }

    window.addEventListener("storage", async (event) => {
      if (event.storageArea && event.storageArea !== window.localStorage) {
        return
      }
      if (event.key !== null && event.key !== storageKey) return

      if (event.key === null || event.newValue === null) {
        applyRemoteCollections([])
        return
      }

      const loaded = await Store.get<unknown>(STORE_NAMESPACE, key)
      if (E.isLeft(loaded)) return

      const parsed = z.array(schema).safeParse(loaded.right ?? [])
      if (!parsed.success) {
        console.error(
          `Ignoring invalid ${storageKey} update from another tab: ${parsed.error.message}`
        )
        return
      }

      applyRemoteCollections(parsed.data.map(translate))
    })
  }

  private async setupEnvironmentsPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.ENVIRONMENTS
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right ?? []
        const environments = fixBrokenEnvironmentVersion(data)

        const result = ENVIRONMENTS_SCHEMA.safeParse(environments)

        if (result.success) {
          // Check for and handle globals
          const globalIndex = result.data.findIndex(
            (x) => x.name.toLowerCase() === "globals"
          )

          if (globalIndex !== -1) {
            const globalEnv = result.data[globalIndex]
            globalEnv.variables.forEach((variable: GlobalEnvironmentVariable) =>
              addGlobalEnvVariable(variable)
            )
            result.data.splice(globalIndex, 1)
          }

          replaceEnvironments(result.data)
        } else {
          this.showErrorToast(STORE_KEYS.ENVIRONMENTS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.ENVIRONMENTS}-backup`,
            data
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted ENVIRONMENTS:`, loadResult)
    }

    environments$.subscribe(async (envs) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.ENVIRONMENTS, envs)
    })
  }

  private async setupSecretEnvironmentsPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.SECRET_ENVIRONMENTS
    )

    try {
      if (E.isRight(loadResult) && loadResult.right) {
        const result = SECRET_ENVIRONMENT_VARIABLE_SCHEMA.safeParse(
          loadResult.right
        )

        if (result.success) {
          this.secretEnvironmentService.loadSecretEnvironmentsFromPersistedState(
            result.data
          )
        } else {
          this.showErrorToast(STORE_KEYS.SECRET_ENVIRONMENTS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.SECRET_ENVIRONMENTS}-backup`,
            loadResult.right
          )
          console.error(
            `Failed parsing persisted SECRET_ENVIRONMENTS:`,
            JSON.stringify(loadResult.right)
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted SECRET_ENVIRONMENTS:`, loadResult)
    }

    watchDebounced(
      this.secretEnvironmentService.persistableSecretEnvironments,
      async (newData: Record<string, SecretVariable[]>) => {
        await Store.set(
          STORE_NAMESPACE,
          STORE_KEYS.SECRET_ENVIRONMENTS,
          newData
        )
      },
      { debounce: 500 }
    )
  }

  private async setupCurrentEnvironmentValuePersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.CURRENT_ENVIRONMENT_VALUE
    )

    try {
      if (E.isRight(loadResult) && loadResult.right) {
        const result = CURRENT_ENVIRONMENT_VALUE_SCHEMA.safeParse(
          loadResult.right
        )

        if (result.success) {
          this.currentEnvironmentValueService.loadEnvironmentsFromPersistedState(
            result.data
          )
        } else {
          this.showErrorToast(STORE_KEYS.CURRENT_ENVIRONMENT_VALUE)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.CURRENT_ENVIRONMENT_VALUE}-backup`,
            loadResult.right
          )
          console.error(
            `Failed parsing persisted CURRENT_ENVIRONMENT_VALUE:`,
            JSON.stringify(loadResult.right)
          )
        }
      }
    } catch (_e) {
      console.error(
        `Failed parsing persisted CURRENT_ENVIRONMENT_VALUE:`,
        loadResult
      )
    }

    watchDebounced(
      this.currentEnvironmentValueService.persistableEnvironments,
      async (newData: Record<string, Variable[]>) => {
        await Store.set(
          STORE_NAMESPACE,
          STORE_KEYS.CURRENT_ENVIRONMENT_VALUE,
          newData
        )
      },
      { debounce: 500 }
    )
  }

  private async setupSelectedEnvPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.SELECTED_ENV
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right ?? { type: "NO_ENV_SELECTED" as const }
        const result = SELECTED_ENV_INDEX_SCHEMA.safeParse(data)

        if (result.success) {
          if (result.data !== null) {
            setSelectedEnvironmentIndex(result.data)
          } else {
            setSelectedEnvironmentIndex({ type: "NO_ENV_SELECTED" })
          }
        } else {
          this.showErrorToast(STORE_KEYS.SELECTED_ENV)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.SELECTED_ENV}-backup`,
            data
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted SELECTED_ENV:`, loadResult)
    }

    selectedEnvironmentIndex$.subscribe(async (index) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.SELECTED_ENV, index)
    })
  }

  private async setupCurrentSortValuesPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.CURRENT_SORT_VALUES
    )

    try {
      if (E.isRight(loadResult) && loadResult.right) {
        const result = CURRENT_SORT_VALUES_SCHEMA.safeParse(loadResult.right)

        if (result.success) {
          this.currentSortValuesService.loadCurrentSortValuesFromPersistedState(
            result.data
          )
        } else {
          this.showErrorToast(STORE_KEYS.CURRENT_SORT_VALUES)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.CURRENT_SORT_VALUES}-backup`,
            loadResult.right
          )
          console.error(
            `Failed parsing persisted CURRENT_SORT_VALUES:`,
            JSON.stringify(loadResult.right)
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted CURRENT_SORT_VALUES:`, loadResult)
    }

    watchDebounced(
      this.currentSortValuesService.persistableCurrentSortValues,
      async (newData: Record<string, CurrentSortOption>) => {
        await Store.set(
          STORE_NAMESPACE,
          STORE_KEYS.CURRENT_SORT_VALUES,
          newData
        )
      },
      { debounce: 500 }
    )
  }

  private async setupWebsocketPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.WEBSOCKET
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right
        if (data) {
          const result = WEBSOCKET_REQUEST_SCHEMA.safeParse(data)

          if (result.success) {
            if (result.data !== null) {
              setWSRequest(result.data)
            } else {
              setWSRequest(undefined)
            }
          } else {
            this.showErrorToast(STORE_KEYS.WEBSOCKET)
            await Store.set(
              STORE_NAMESPACE,
              `${STORE_KEYS.WEBSOCKET}-backup`,
              data
            )
          }
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted WEBSOCKET:`, loadResult)
    }

    WSRequest$.subscribe(async (req) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.WEBSOCKET, req)
    })
  }

  private async setupSocketIOPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.SOCKETIO
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right
        if (data) {
          const result = SOCKET_IO_REQUEST_SCHEMA.safeParse(data)

          if (result.success) {
            if (result.data !== null) {
              setSIORequest(result.data)
            } else {
              setSIORequest(undefined)
            }
          } else {
            this.showErrorToast(STORE_KEYS.SOCKETIO)
            await Store.set(
              STORE_NAMESPACE,
              `${STORE_KEYS.SOCKETIO}-backup`,
              data
            )
          }
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted SOCKETIO:`, loadResult)
    }

    SIORequest$.subscribe(async (req) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.SOCKETIO, req)
    })
  }

  private async setupSSEPersistence() {
    const loadResult = await Store.get<any>(STORE_NAMESPACE, STORE_KEYS.SSE)

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right
        if (data) {
          const result = SSE_REQUEST_SCHEMA.safeParse(data)

          if (result.success) {
            if (result.data !== null) {
              setSSERequest(result.data)
            } else {
              setSSERequest(undefined)
            }
          } else {
            this.showErrorToast(STORE_KEYS.SSE)
            await Store.set(STORE_NAMESPACE, `${STORE_KEYS.SSE}-backup`, data)
          }
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted SSE:`, loadResult)
    }

    SSERequest$.subscribe(async (req) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.SSE, req)
    })
  }

  private async setupMQTTPersistence() {
    const loadResult = await Store.get<any>(STORE_NAMESPACE, STORE_KEYS.MQTT)

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right
        if (data) {
          const result = MQTT_REQUEST_SCHEMA.safeParse(data)

          if (result.success) {
            if (result.data !== null) {
              setMQTTRequest(result.data)
            } else {
              setMQTTRequest(undefined)
            }
          } else {
            this.showErrorToast(STORE_KEYS.MQTT)
            await Store.set(STORE_NAMESPACE, `${STORE_KEYS.MQTT}-backup`, data)
          }
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted MQTT:`, loadResult)
    }

    MQTTRequest$.subscribe(async (req) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.MQTT, req)
    })
  }

  private async setupGlobalEnvsPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.GLOBAL_ENV
    )

    try {
      if (E.isRight(loadResult)) {
        const data = loadResult.right ?? []
        const result = GLOBAL_ENVIRONMENT_SCHEMA.safeParse(data)

        if (result.success) {
          setGlobalEnvVariables(result.data)
        } else {
          this.showErrorToast(STORE_KEYS.GLOBAL_ENV)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.GLOBAL_ENV}-backup`,
            data
          )
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted GLOBAL_ENV:`, loadResult)
    }

    globalEnv$.subscribe(async (vars) => {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GLOBAL_ENV, vars)
    })
  }

  private async setupWorkspaceTabsPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.REST_TABS
    )

    try {
      if (E.isRight(loadResult) && loadResult.right) {
        // Correcting the request schema for broken data
        const orderedDocs = fixBrokenRequestVersion(
          cloneDeep(loadResult.right.orderedDocs) ?? []
        )

        const transformedTabs = {
          ...loadResult.right,
          orderedDocs,
        }
        const result = WORKSPACE_TABS_STATE_SCHEMA.safeParse(transformedTabs)
        if (result.success) {
          // SAFETY: We know the schema matches
          this.workspaceTabsService.loadTabsFromPersistedState(
            result.data as PersistableTabState<HoppTabDocument>
          )
        } else {
          this.showErrorToast(STORE_KEYS.REST_TABS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.REST_TABS}-backup`,
            loadResult.right
          )
          console.error(
            `Failed parsing persisted REST_TABS:`,
            JSON.stringify(loadResult.right)
          )
          // NOTE: Still loading data to match legacy behavior
          this.workspaceTabsService.loadTabsFromPersistedState(loadResult.right)
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted REST_TABS:`, loadResult)
    }

    watchDebounced(
      this.workspaceTabsService.persistableTabState,
      async (newData) => {
        const result = await Store.set(
          STORE_NAMESPACE,
          STORE_KEYS.REST_TABS,
          newData
        )

        // A failed write (e.g. QuotaExceededError) silently freezes the
        // persisted state for every REST tab at the last write that fit.
        if (E.isLeft(result)) {
          console.error(
            `Failed persisting ${STORE_KEYS.REST_TABS}:`,
            result.left
          )
        }
      },
      { debounce: 500, deep: true }
    )
  }

  private async setupGQLTabsPersistence() {
    const loadResult = await Store.get<any>(
      STORE_NAMESPACE,
      STORE_KEYS.GQL_TABS
    )

    try {
      if (E.isRight(loadResult) && loadResult.right) {
        const result = GQL_TAB_STATE_SCHEMA.safeParse(loadResult.right)

        if (result.success) {
          // SAFETY: We know the schema matches
          this.gqlTabService.loadTabsFromPersistedState(
            result.data as PersistableTabState<HoppGQLDocument>
          )
        } else {
          this.showErrorToast(STORE_KEYS.GQL_TABS)
          await Store.set(
            STORE_NAMESPACE,
            `${STORE_KEYS.GQL_TABS}-backup`,
            loadResult.right
          )
          console.error(
            `Failed parsing persisted GQL_TABS:`,
            JSON.stringify(loadResult.right)
          )
          // NOTE: Still loading data to match legacy behavior
          this.gqlTabService.loadTabsFromPersistedState(loadResult.right)
        }
      }
    } catch (_e) {
      console.error(`Failed parsing persisted GQL_TABS:`, loadResult)
    }

    watchDebounced(
      this.gqlTabService.persistableTabState,
      async (newData) => {
        await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_TABS, newData)
      },
      { debounce: 500, deep: true }
    )
  }

  public async setupFirst() {
    diag("persistence", "setupFirst() start")
    await this.init()
    diag("persistence", "setupFirst() init done, running migrations")
    await this.runMigrations()
    await this.checkAndMigrateOldSettings()
    diag("persistence", "setupFirst() complete")
  }

  public async setupLater() {
    diag("persistence", "setupLater() start - loading all persisted data")
    await Promise.all([
      this.setupLocalStatePersistence(),

      this.setupSettingsPersistence(),
      this.setupRESTHistoryPersistence(),
      this.setupGQLHistoryPersistence(),
      this.setupRESTCollectionsPersistence(),
      this.setupGQLCollectionsPersistence(),

      this.setupEnvironmentsPersistence(),
      this.setupGlobalEnvsPersistence(),
      this.setupSelectedEnvPersistence(),

      this.setupWebsocketPersistence(),
      this.setupSocketIOPersistence(),
      this.setupSSEPersistence(),
      this.setupMQTTPersistence(),
      this.setupWorkspaceTabsPersistence(),
      this.setupGQLTabsPersistence(),

      this.setupSecretEnvironmentsPersistence(),
      this.setupCurrentEnvironmentValuePersistence(),

      this.setupCurrentSortValuesPersistence(),
    ])
  }

  /**
   * Gets a typed value from persistence, deserialization is automatic.
   * No need to use JSON.parse on the result, it's handled internally by the store.
   * @param key The key to retrieve
   * @returns Either containing the typed value or an error
   */
  public async get<T>(
    key: (typeof STORE_KEYS)[keyof typeof STORE_KEYS]
  ): Promise<E.Either<StoreError, T | undefined>> {
    return await Store.get<T>(STORE_NAMESPACE, key)
  }

  /**
   * Gets a value from persistence, discards error and returns null on failure.
   * No need to use JSON.parse on the result, it's handled internally by the store.
   * NOTE: Use this cautiously, try to always use `get`, handling error at call site is better
   * @param key The key to retrieve
   * @returns The typed value or null if not found or on error
   */
  public async getNullable<T>(
    key: (typeof STORE_KEYS)[keyof typeof STORE_KEYS]
  ): Promise<T | null> {
    const r = await Store.get<T>(STORE_NAMESPACE, key)

    if (E.isLeft(r)) return null

    return r.right ?? null
  }

  /**
   * Gets a value from local config
   * @deprecated Use get<T>() instead which provides automatic deserialization and type safety.
   * With get<T>(), there's no need to use JSON.parse on the result.
   * @param name The name of the config to retrieve
   * @returns The config value as string, null or undefined
   */
  public async getLocalConfig(
    name: string
  ): Promise<string | null | undefined> {
    const result = await Store.get<string>(STORE_NAMESPACE, name)
    if (E.isRight(result)) {
      return result.right
    }
    return null
  }

  /**
   * Sets a value in persistence with proper type safety and automatic serialization.
   * No need to use JSON.stringify on the value, it's handled internally by the store.
   * @param key The key to set
   * @param value The value to set (passed directly without manual serialization)
   * @returns Either containing void or an error
   */
  public async set<T>(
    key: (typeof STORE_KEYS)[keyof typeof STORE_KEYS],
    value: T
  ): Promise<E.Either<StoreError, void>> {
    return await Store.set(STORE_NAMESPACE, key, value)
  }

  /**
   * Sets a value in persistence
   * @deprecated Use set<T>() instead which provides automatic serialization and type safety.
   * With set<T>(), there's no need to use JSON.stringify on the value before passing it.
   * @param key The key to set
   * @param value The value to set as string
   */
  public async setLocalConfig(key: string, value: string): Promise<void> {
    await Store.set(STORE_NAMESPACE, key, value)
  }

  /**
   * Clear config value from persistence
   * @param key The key to remove
   * @returns Either containing boolean or an error
   */
  public async remove(
    key: (typeof STORE_KEYS)[keyof typeof STORE_KEYS]
  ): Promise<E.Either<StoreError, boolean>> {
    return await Store.remove(STORE_NAMESPACE, key)
  }

  /**
   * Clear config value from persistence
   * @deprecated Use remove() instead which provides proper error handling and type safety.
   * @param key The key to remove
   */
  public async removeLocalConfig(key: string): Promise<void> {
    await Store.remove(STORE_NAMESPACE, key)
  }
}
