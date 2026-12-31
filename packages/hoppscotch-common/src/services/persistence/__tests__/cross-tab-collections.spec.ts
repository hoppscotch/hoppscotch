/* eslint-disable no-restricted-globals, no-restricted-syntax */

import * as E from "fp-ts/Either"
import { cloneDeep } from "lodash-es"
import { TestContainer } from "dioc/testing"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { getKernelMode, initKernel } from "@hoppscotch/kernel"
import { Store } from "~/kernel/store"
import {
  editGraphqlRequest,
  editRESTRequest,
  graphqlCollectionStore,
  getRequestIdentity,
  countRequestIdentityMatches,
  findRequestIndexByIdentity,
  removeGraphqlRequest,
  removeRESTRequest,
  restCollectionStore,
  setGraphqlCollections,
  setRESTCollections,
} from "~/newstore/collections"
import { GQLTabService } from "~/services/tab/graphql"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import {
  PersistenceService,
  STORE_KEYS,
  STORE_NAMESPACE,
} from "../../persistence"
import { GQL_TAB_STATE_SCHEMA } from "../validation-schemas"
import { GQL_COLLECTIONS_MOCK, REST_COLLECTIONS_MOCK } from "./__mocks__"

initKernel(getKernelMode())

vi.mock("~/modules/i18n", () => ({
  __esModule: true,
  getI18n: vi.fn().mockImplementation(() => () => "test"),
}))

vi.mock("~/composables/toast", () => ({
  useToast: () => ({ error: vi.fn() }),
}))

const makeCollections = (base: typeof REST_COLLECTIONS_MOCK, name: string) => {
  const collections = cloneDeep(base)
  collections[0].name = name
  return collections
}

const makeRESTCollectionsWithRequests = () => {
  const collections = cloneDeep(REST_COLLECTIONS_MOCK)
  const template = collections[0].requests[0]
  const requestA = { ...template, name: "Request A", _ref_id: "req_a" }
  const requestB = { ...template, name: "Request B", _ref_id: "req_b" }
  collections[0].requests = [requestA, requestB]
  return { collections, requestA }
}

const makeGQLCollectionsWithRequests = () => {
  const collections = cloneDeep(GQL_COLLECTIONS_MOCK)
  const template = collections[0].requests[0]
  const requestA = {
    ...template,
    name: "Request A",
    _ref_id: "gql_req_a",
  }
  const requestB = {
    ...template,
    name: "Request B",
    _ref_id: "gql_req_b",
  }
  collections[0].requests = [requestA, requestB]
  return { collections, requestA }
}

const dispatchStorageEvent = (
  key: string | null,
  newValue: string | null,
  oldValue: string | null = null
) => {
  window.dispatchEvent(
    new StorageEvent("storage", {
      key,
      newValue,
      oldValue,
      storageArea: window.localStorage,
    })
  )
}

describe("collection persistence across browser tabs", () => {
  let service: PersistenceService
  let workspaceTabs: WorkspaceTabsService
  let gqlTabs: GQLTabService

  beforeAll(async () => {
    window.localStorage.clear()
    const container = new TestContainer()
    container.bind(PersistenceService)
    service = container.bind(PersistenceService)
    workspaceTabs = container.bind(WorkspaceTabsService)
    gqlTabs = container.bind(GQLTabService)

    const internal = service as unknown as {
      setupRESTCollectionsPersistence(): Promise<void>
      setupGQLCollectionsPersistence(): Promise<void>
    }
    await internal.setupRESTCollectionsPersistence()
    await internal.setupGQLCollectionsPersistence()
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  beforeEach(async () => {
    window.localStorage.clear()
    setRESTCollections([])
    setGraphqlCollections([])

    // Let the local-change subscriptions finish writing the reset state
    // before a test seeds storage for another tab.
    await vi.waitFor(async () => {
      const [restStored, gqlStored] = await Promise.all([
        Store.get<unknown>(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS),
        Store.get<unknown>(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS),
      ])
      expect(E.isRight(restStored) && (restStored.right ?? [])).toEqual([])
      expect(E.isRight(gqlStored) && (gqlStored.right ?? [])).toEqual([])
    })
    window.localStorage.clear()
  })

  it("applies a REST collection created in another tab without echoing a write back", async () => {
    const remoteCollections = makeCollections(
      REST_COLLECTIONS_MOCK,
      "Orders API"
    )
    const writeResult = await Store.set(
      STORE_NAMESPACE,
      STORE_KEYS.REST_COLLECTIONS,
      remoteCollections
    )
    expect(E.isRight(writeResult)).toBe(true)

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem")

    dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

    await vi.waitFor(() => {
      expect(restCollectionStore.value.state.map((c) => c.name)).toEqual([
        "Orders API",
      ])
    })
    expect(setItemSpy).not.toHaveBeenCalled()

    setItemSpy.mockRestore()

    const localCollection = makeCollections(
      REST_COLLECTIONS_MOCK,
      "Billing API"
    )[0]
    setRESTCollections([...restCollectionStore.value.state, localCollection])

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof REST_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(stored.right?.map((c) => c.name)).toEqual([
          "Orders API",
          "Billing API",
        ])
      }
    })
  })

  it("applies a GQL collection created in another tab without echoing a write back", async () => {
    const remoteCollections = makeCollections(
      GQL_COLLECTIONS_MOCK,
      "Orders API"
    )
    const writeResult = await Store.set(
      STORE_NAMESPACE,
      STORE_KEYS.GQL_COLLECTIONS,
      remoteCollections
    )
    expect(E.isRight(writeResult)).toBe(true)

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.GQL_COLLECTIONS}`
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem")

    dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

    await vi.waitFor(() => {
      expect(graphqlCollectionStore.value.state.map((c) => c.name)).toEqual([
        "Orders API",
      ])
    })
    expect(setItemSpy).not.toHaveBeenCalled()

    setItemSpy.mockRestore()

    const localCollection = makeCollections(
      GQL_COLLECTIONS_MOCK,
      "Billing API"
    )[0]
    setGraphqlCollections([
      ...graphqlCollectionStore.value.state,
      localCollection,
    ])

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof GQL_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(stored.right?.map((c) => c.name)).toEqual([
          "Orders API",
          "Billing API",
        ])
      }
    })
  })

  it("ignores malformed stored collection data from another tab", async () => {
    const currentCollections = makeCollections(
      REST_COLLECTIONS_MOCK,
      "Orders API"
    )
    setRESTCollections(currentCollections)

    await vi.waitFor(async () => {
      const stored = await Store.get<unknown>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(
        E.isRight(stored) && Array.isArray(stored.right) && stored.right.length
      ).toBe(1)
    })

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    window.localStorage.setItem(storageKey, "not-valid-stored-data")

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    dispatchStorageEvent(storageKey, "not-valid-stored-data")

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(restCollectionStore.value.state.map((c) => c.name)).toEqual([
      "Orders API",
    ])
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it("clears collections when another tab clears storage", async () => {
    setRESTCollections(makeCollections(REST_COLLECTIONS_MOCK, "Orders API"))

    await vi.waitFor(async () => {
      const stored = await Store.get<unknown>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(
        E.isRight(stored) && Array.isArray(stored.right) && stored.right.length
      ).toBe(1)
    })

    window.localStorage.clear()
    dispatchStorageEvent(null, null)

    await vi.waitFor(() => {
      expect(restCollectionStore.value.state).toEqual([])
    })
  })

  it("updates open REST request save contexts when another tab reorders or deletes a request", async () => {
    const { collections, requestA } = makeRESTCollectionsWithRequests()
    setRESTCollections(collections)

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof REST_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(stored.right?.[0].requests.map((req) => req.name)).toEqual([
          "Request A",
          "Request B",
        ])
      }
    })

    const tab = workspaceTabs.createNewTab(
      {
        type: "request",
        request: cloneDeep(requestA),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          requestRefID: "req_a",
        },
      },
      false
    )

    const exampleTab = workspaceTabs.createNewTab(
      {
        type: "example-response",
        response: {} as never,
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          exampleID: "0",
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    try {
      const reordered = cloneDeep(collections)
      reordered[0].requests = [
        reordered[0].requests[1],
        reordered[0].requests[0],
      ]
      expect(
        E.isRight(
          await Store.set(
            STORE_NAMESPACE,
            STORE_KEYS.REST_COLLECTIONS,
            reordered
          )
        )
      ).toBe(true)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          restCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A"])
      })

      const doc = workspaceTabs.getTabRef(tab.id).value.document
      expect(doc.type).toBe("request")
      if (doc.type === "request") {
        expect(doc.saveContext).toMatchObject({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 1,
          requestRefID: "req_a",
        })
        expect(doc.request.name).toBe("Request A")
      }

      const exampleDoc = workspaceTabs.getTabRef(exampleTab.id).value.document
      expect(exampleDoc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        exampleID: "0",
      })

      const deleted = cloneDeep(reordered)
      deleted[0].requests = [deleted[0].requests[0]]
      expect(
        E.isRight(
          await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, deleted)
        )
      ).toBe(true)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          restCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B"])
      })

      const deletedDoc = workspaceTabs.getTabRef(tab.id).value.document
      if (deletedDoc.type === "request") {
        expect(deletedDoc.saveContext).toBeUndefined()
        expect(deletedDoc.isDirty).toBe(true)
      }
      expect(
        workspaceTabs.getTabRef(exampleTab.id).value.document.saveContext
      ).toBeUndefined()
    } finally {
      workspaceTabs.closeTab(tab.id)
      workspaceTabs.closeTab(exampleTab.id)
    }
  })

  it("updates legacy GQL tab save contexts when another tab reorders or deletes a request", async () => {
    const { collections, requestA } = makeGQLCollectionsWithRequests()
    setGraphqlCollections(collections)

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof GQL_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(stored.right?.[0].requests.map((req) => req.name)).toEqual([
          "Request A",
          "Request B",
        ])
      }
    })

    const tab = gqlTabs.createNewTab(
      {
        request: cloneDeep(requestA),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.GQL_COLLECTIONS}`
    try {
      const reordered = cloneDeep(collections)
      reordered[0].requests = [
        reordered[0].requests[1],
        reordered[0].requests[0],
      ]
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS, reordered)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A"])
      })

      const doc = gqlTabs.getTabRef(tab.id).value.document
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      const deleted = cloneDeep(reordered)
      deleted[0].requests = [deleted[0].requests[0]]
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS, deleted)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B"])
      })

      expect(doc.saveContext).toBeUndefined()
      expect(doc.isDirty).toBe(true)
    } finally {
      gqlTabs.closeTab(tab.id)
    }
  })

  it("keeps save contexts on the matching request when duplicate identities exist", async () => {
    const { collections, requestA } = makeGQLCollectionsWithRequests()
    const duplicate = {
      ...cloneDeep(requestA),
      name: "Request A - Duplicate",
    }
    collections[0].requests = [requestA, duplicate]
    setGraphqlCollections(collections)

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof GQL_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(stored.right?.[0].requests.map((req) => req.name)).toEqual([
          "Request A",
          "Request A - Duplicate",
        ])
      }
    })

    const tab = gqlTabs.createNewTab(
      {
        request: cloneDeep(duplicate),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 1,
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.GQL_COLLECTIONS}`
    try {
      const renamed = cloneDeep(collections)
      renamed[0].name = "Renamed Collection"
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS, renamed)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(graphqlCollectionStore.value.state[0].name).toBe(
          "Renamed Collection"
        )
      })

      const doc = gqlTabs.getTabRef(tab.id).value.document
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      const originalDeleted = cloneDeep(renamed)
      originalDeleted[0].requests = [originalDeleted[0].requests[1]]
      await Store.set(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_COLLECTIONS,
        originalDeleted
      )
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request A - Duplicate"])
      })
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 0,
      })
    } finally {
      gqlTabs.closeTab(tab.id)
    }
  })

  it("keeps save contexts when a reparsed request gets a new ID", async () => {
    const { collections, requestA } = makeRESTCollectionsWithRequests()
    setRESTCollections(collections)

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof REST_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
    })

    const tab = workspaceTabs.createNewTab(
      {
        type: "request",
        request: cloneDeep(requestA),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          requestRefID: "req_a",
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    try {
      // Simulate another tab reparsing legacy data without request _ref_ids,
      // which generates a fresh ID, and reordering the requests.
      const legacy = cloneDeep(collections)
      legacy[0].requests[0]._ref_id = "req_regenerated"
      legacy[0].requests = [legacy[0].requests[1], legacy[0].requests[0]]
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, legacy)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          restCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A"])
      })

      const doc = workspaceTabs.getTabRef(tab.id).value.document
      if (doc.type !== "request") throw new Error("Expected a request tab")
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })
      const regeneratedId =
        restCollectionStore.value.state[0].requests[1]._ref_id
      expect(regeneratedId).toBe("req_regenerated")
      expect(doc.saveContext?.requestRefID).toBe(regeneratedId)
      // Reconciled identity is remembered without mutating the open request,
      // so deep request watchers do not mark this clean tab dirty.
      expect(doc.request._ref_id).toBe("req_a")
      expect(doc.isDirty).toBe(false)

      // Saving the open tab must keep the stored target's new identity
      // instead of restoring the old id from the document.
      editRESTRequest("0", 1, doc.request)
      expect(doc.isDirty).toBe(false)
      expect(doc.request._ref_id).toBe("req_a")
      await vi.waitFor(async () => {
        const stored = await Store.get<typeof REST_COLLECTIONS_MOCK>(
          STORE_NAMESPACE,
          STORE_KEYS.REST_COLLECTIONS
        )
        expect(E.isRight(stored)).toBe(true)
        if (E.isRight(stored)) {
          expect(stored.right[0].requests[1]._ref_id).toBe("req_regenerated")
        }
      })

      const renamed = cloneDeep(legacy)
      renamed[0].requests[1].name = "Request A Renamed"
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, renamed)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          restCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A Renamed"])
      })
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_regenerated",
      })
      expect(doc.request._ref_id).toBe("req_a")
      expect(doc.isDirty).toBe(false)
    } finally {
      workspaceTabs.closeTab(tab.id)
    }
  })

  it("detaches tabs when another tab deletes a request whose copy remains", async () => {
    const { collections, requestA } = makeRESTCollectionsWithRequests()
    const original = cloneDeep(collections[0])
    original.name = "Original"
    original.requests = [requestA]
    const copy = cloneDeep(original)
    copy.name = "Copy"
    copy.requests = [{ ...cloneDeep(requestA), _ref_id: "req_copy" }]

    setRESTCollections([original, copy] as unknown as typeof collections)
    await vi.waitFor(async () => {
      const stored = await Store.get<unknown>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(Array.isArray(stored.right) && stored.right).toHaveLength(2)
      }
    })

    const tab = workspaceTabs.createNewTab(
      {
        type: "request",
        request: cloneDeep(requestA),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          requestRefID: "req_a",
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    try {
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, [
        cloneDeep(copy),
      ])
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(restCollectionStore.value.state[0].name).toBe("Copy")
      })
      const doc = workspaceTabs.getTabRef(tab.id).value.document
      if (doc.type !== "request") throw new Error("Expected a request tab")
      expect(doc.saveContext).toBeUndefined()
      expect(doc.isDirty).toBe(true)
      expect(doc.request._ref_id).toBe("req_a")
      expect(doc.request.responses).toEqual({})
    } finally {
      workspaceTabs.closeTab(tab.id)
    }
  })

  it("clears saved responses on workspace GraphQL request tabs when another tab deletes the request", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    setRESTCollections(collections)

    await vi.waitFor(async () => {
      const stored = await Store.get<typeof REST_COLLECTIONS_MOCK>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
    })

    const gqlRequest = {
      ...cloneDeep(GQL_COLLECTIONS_MOCK[0].requests[0]),
      name: "Request A",
      _ref_id: "req_a",
      responses: { saved: {} as never },
    }
    const tab = workspaceTabs.createNewTab(
      {
        type: "gql-request",
        request: gqlRequest,
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          requestRefID: "req_a",
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    try {
      const remaining = cloneDeep(collections)
      remaining[0].requests = [remaining[0].requests[1]]
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, remaining)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          restCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B"])
      })

      const doc = workspaceTabs.getTabRef(tab.id).value.document
      if (doc.type !== "gql-request") throw new Error("Expected a gql tab")
      expect(doc.saveContext).toBeUndefined()
      expect(doc.isDirty).toBe(true)
      expect(doc.request.responses).toEqual({})
    } finally {
      workspaceTabs.closeTab(tab.id)
    }
  })

  it("falls back when a saved request ref id is empty", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    setRESTCollections(collections)
    await vi.waitFor(async () => {
      const stored = await Store.get<unknown>(
        STORE_NAMESPACE,
        STORE_KEYS.REST_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) {
        expect(Array.isArray(stored.right) && stored.right).toHaveLength(1)
      }
    })

    const tab = workspaceTabs.createNewTab(
      {
        type: "request",
        request: cloneDeep(collections[0].requests[0]),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          requestRefID: "",
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.REST_COLLECTIONS}`
    try {
      const updated = cloneDeep(collections)
      updated[0].requests[0].name = "Request A Renamed"
      updated[0].requests = [updated[0].requests[1], updated[0].requests[0]]
      await Store.set(STORE_NAMESPACE, STORE_KEYS.REST_COLLECTIONS, updated)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          restCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A Renamed"])
      })
      const doc = workspaceTabs.getTabRef(tab.id).value.document
      if (doc.type !== "request") throw new Error("Expected a request tab")
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_a",
      })
      expect(doc.isDirty).toBe(false)
    } finally {
      workspaceTabs.closeTab(tab.id)
    }
  })

  it("keeps updated identity fields when the stored identity is absent or empty", () => {
    const { collections } = makeRESTCollectionsWithRequests()
    const requests = collections[0].requests as unknown as Array<
      Record<string, unknown>
    >
    requests[0]._ref_id = ""
    delete requests[0].id
    requests[1]._ref_id = "stored_ref"
    delete requests[1].id
    setRESTCollections(collections)

    editRESTRequest("0", 0, {
      ...(cloneDeep(requests[0]) as object),
      _ref_id: "fresh_ref",
      id: "backend_a",
    } as never)
    editRESTRequest("0", 1, {
      ...(cloneDeep(requests[1]) as object),
      _ref_id: "source_ref",
      id: "backend_b",
    } as never)

    const [first, second] = restCollectionStore.value.state[0]
      .requests as unknown as Array<Record<string, unknown>>
    expect(first._ref_id).toBe("fresh_ref")
    expect(first.id).toBe("backend_a")
    expect(second._ref_id).toBe("stored_ref")
    expect(second.id).toBe("backend_b")
  })

  it("keeps legacy GraphQL tabs attached after a request ID change and later edit", async () => {
    const { collections, requestA } = makeGQLCollectionsWithRequests()
    setGraphqlCollections(collections)
    await vi.waitFor(async () => {
      const stored = await Store.get<unknown>(
        STORE_NAMESPACE,
        STORE_KEYS.GQL_COLLECTIONS
      )
      expect(E.isRight(stored)).toBe(true)
      if (E.isRight(stored)) expect(Array.isArray(stored.right)).toBe(true)
    })

    const tab = gqlTabs.createNewTab(
      {
        request: cloneDeep(requestA),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
        },
      },
      false
    )

    const storageKey = `${STORE_NAMESPACE}:${STORE_KEYS.GQL_COLLECTIONS}`
    try {
      const renamedId = cloneDeep(collections)
      renamedId[0].requests[0]._ref_id = "gql_req_regenerated"
      renamedId[0].requests = [
        renamedId[0].requests[1],
        renamedId[0].requests[0],
      ]
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS, renamedId)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A"])
      })
      let doc = gqlTabs.getTabRef(tab.id).value.document
      expect(doc.request._ref_id).toBe("gql_req_a")
      expect(doc.isDirty).toBe(false)
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "gql_req_regenerated",
      })
      expect(
        gqlTabs.getTabRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 1,
        })?.value.id
      ).toBe(tab.id)

      editGraphqlRequest("0", 1, doc.request)
      expect(doc.isDirty).toBe(false)
      expect(doc.request._ref_id).toBe("gql_req_a")
      await vi.waitFor(async () => {
        const stored = await Store.get<typeof GQL_COLLECTIONS_MOCK>(
          STORE_NAMESPACE,
          STORE_KEYS.GQL_COLLECTIONS
        )
        expect(E.isRight(stored)).toBe(true)
        if (E.isRight(stored)) {
          expect(stored.right[0].requests[1]._ref_id).toBe(
            "gql_req_regenerated"
          )
        }
      })

      // Simulate a reload: only the persisted tab document remains, so the
      // in-memory reconciled identity map no longer knows this tab.
      const persistedState = {
        lastActiveTabID: tab.id,
        orderedDocs: [
          { tabID: tab.id, doc: { ...cloneDeep(doc), response: null } },
        ],
      }
      const parsedState = GQL_TAB_STATE_SCHEMA.safeParse(persistedState)
      expect(parsedState.success).toBe(true)
      if (!parsedState.success) throw new Error("Expected valid tab state")
      gqlTabs.loadTabsFromPersistedState(parsedState.data as never)
      doc = gqlTabs.getTabRef(tab.id).value.document
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "gql_req_regenerated",
      })

      const renamed = cloneDeep(renamedId)
      renamed[0].requests[1].name = "Request A Renamed"
      await Store.set(STORE_NAMESPACE, STORE_KEYS.GQL_COLLECTIONS, renamed)
      dispatchStorageEvent(storageKey, window.localStorage.getItem(storageKey))

      await vi.waitFor(() => {
        expect(
          graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
        ).toEqual(["Request B", "Request A Renamed"])
      })
      expect(doc.saveContext).toMatchObject({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "gql_req_regenerated",
      })
      expect(doc.request._ref_id).toBe("gql_req_a")
      expect(doc.isDirty).toBe(false)
    } finally {
      gqlTabs.closeTab(tab.id)
    }
  })

  it("deletes the intended REST request when indices shift in another tab", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "req_c" }
    collections[0].requests = [...collections[0].requests, requestC]
    setRESTCollections(collections)

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    // Another tab removes A, shifting B from index 1 to index 0.
    removeRESTRequest("0", 0, "req_a")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request B", "Request C"])
    })

    // The delete confirmation captured B at index 1 with its identity.
    removeRESTRequest("0", 1, "req_b")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request C"])
    })
  })

  it("does not delete a different REST request when the intended one is already gone", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "req_c" }
    collections[0].requests = [...collections[0].requests, requestC]
    setRESTCollections(collections)

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    // Another tab removes B first.
    removeRESTRequest("0", 1, "req_b")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request C"])
    })

    // The stale confirmation for B must not delete C at index 1.
    removeRESTRequest("0", 1, "req_b")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request C"])
    })
  })

  it("deletes the intended GQL request when indices shift in another tab", async () => {
    const { collections } = makeGQLCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "gql_req_c" }
    collections[0].requests = [...collections[0].requests, requestC]
    setGraphqlCollections(collections)

    await vi.waitFor(() => {
      expect(
        graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    removeGraphqlRequest("0", 0, "gql_req_a")

    await vi.waitFor(() => {
      expect(
        graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request B", "Request C"])
    })

    removeGraphqlRequest("0", 1, "gql_req_b")

    await vi.waitFor(() => {
      expect(
        graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request C"])
    })
  })

  it("does not delete a different GQL request when the intended one is already gone", async () => {
    const { collections } = makeGQLCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "gql_req_c" }
    collections[0].requests = [...collections[0].requests, requestC]
    setGraphqlCollections(collections)

    await vi.waitFor(() => {
      expect(
        graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    removeGraphqlRequest("0", 1, "gql_req_b")

    await vi.waitFor(() => {
      expect(
        graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request C"])
    })

    removeGraphqlRequest("0", 1, "gql_req_b")

    await vi.waitFor(() => {
      expect(
        graphqlCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request C"])
    })
  })

  it("prefers a non-empty _ref_id and falls back to id for identity", () => {
    expect(getRequestIdentity({ _ref_id: "ref_x", id: "srv_x" })).toEqual(
      "ref_x"
    )
    expect(getRequestIdentity({ _ref_id: "", id: "srv_x" })).toEqual("srv_x")
    expect(getRequestIdentity({ _ref_id: "", id: "" })).toEqual(undefined)
    expect(getRequestIdentity({ _ref_id: "", id: undefined })).toEqual(
      undefined
    )
    expect(getRequestIdentity(undefined)).toEqual(undefined)
  })

  it("deletes a request with empty _ref_id by its server id after a shift", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "req_c" }
    collections[0].requests[0] = {
      ...collections[0].requests[0],
      _ref_id: "",
      id: "srv_a",
    }
    collections[0].requests[1] = {
      ...collections[0].requests[1],
      _ref_id: "",
      id: "srv_b",
    }
    collections[0].requests = [...collections[0].requests, requestC]
    setRESTCollections(collections)

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    removeRESTRequest("0", 0, "srv_a")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request B", "Request C"])
    })

    removeRESTRequest("0", 1, "srv_b")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request C"])
    })
  })

  it("deletes the selected copy when duplicate requests share an identity", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    collections[0].requests[0] = {
      ...collections[0].requests[0],
      _ref_id: "dup_ref",
    }
    collections[0].requests[1] = {
      ...collections[0].requests[1],
      _ref_id: "dup_ref",
    }
    setRESTCollections(collections)

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B"])
    })

    removeRESTRequest("0", 1, "dup_ref")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A"])
    })
  })

  it("does not delete when a duplicated identity is ambiguous", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "req_c" }
    collections[0].requests[0] = {
      ...collections[0].requests[0],
      _ref_id: "dup_ref",
    }
    collections[0].requests[1] = {
      ...collections[0].requests[1],
      _ref_id: "dup_ref",
    }
    collections[0].requests = [...collections[0].requests, requestC]
    setRESTCollections(collections)

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    removeRESTRequest("0", 2, "dup_ref")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })
  })

  it("deletes by server id when the request also has a local identity", async () => {
    const { collections } = makeRESTCollectionsWithRequests()
    const template = collections[0].requests[0]
    const requestC = { ...template, name: "Request C", _ref_id: "req_c" }
    collections[0].requests[1] = {
      ...collections[0].requests[1],
      id: "srv_b",
    }
    collections[0].requests = [...collections[0].requests, requestC]
    setRESTCollections(collections)

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request A", "Request B", "Request C"])
    })

    removeRESTRequest("0", 0, "req_a")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request B", "Request C"])
    })

    removeRESTRequest("0", 1, "srv_b")

    await vi.waitFor(() => {
      expect(
        restCollectionStore.value.state[0].requests.map((req) => req.name)
      ).toEqual(["Request C"])
    })
  })

  it("treats a moved duplicate capture as ambiguous when the preferred copy is gone", () => {
    const folder = [
      { _ref_id: "dup", name: "Orig" },
      { _ref_id: "req_c", name: "C" },
    ]
    expect(countRequestIdentityMatches(folder, "dup")).toBe(1)
    expect(findRequestIndexByIdentity(folder, "dup", 1, 2)).toBe(-1)
  })

  it("resolves a uniquely captured request that moved", () => {
    const folder = [
      { _ref_id: "req_c", name: "C" },
      { _ref_id: "dup", name: "Dup" },
    ]
    expect(findRequestIndexByIdentity(folder, "dup", 0, 1)).toBe(1)
  })

  it("keeps the preferred copy when duplicates exist", () => {
    const folder = [
      { _ref_id: "dup", name: "Orig" },
      { _ref_id: "dup", name: "Copy" },
    ]
    expect(findRequestIndexByIdentity(folder, "dup", 1, 2)).toBe(1)
  })
})
