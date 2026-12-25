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
  graphqlCollectionStore,
  restCollectionStore,
  setGraphqlCollections,
  setRESTCollections,
} from "~/newstore/collections"
import {
  PersistenceService,
  STORE_KEYS,
  STORE_NAMESPACE,
} from "../../persistence"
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

const dispatchStorageEvent = (
  key: string,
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

  beforeAll(async () => {
    window.localStorage.clear()
    const container = new TestContainer()
    container.bind(PersistenceService)
    service = container.bind(PersistenceService)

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
})
