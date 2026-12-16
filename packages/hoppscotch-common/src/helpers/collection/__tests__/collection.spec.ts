import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestContainer } from "dioc/testing"
import { getDefaultRESTRequest } from "~/helpers/rest/default"
import { getDefaultGQLRequest } from "~/helpers/graphql/default"
import { HoppTabSaveContext } from "~/helpers/tab/document"
import { HoppGQLSaveContext } from "~/helpers/graphql/document"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import { GQLTabService } from "~/services/tab/graphql"
import {
  resolvePostMoveDestinationPath,
  resolveSaveContextOnCollectionReorder,
  resolveSaveContextOnFolderDrop,
  updateSaveContextForAffectedRequests,
} from "../collection"

const holder = vi.hoisted(() => ({
  container: null as null | { bind: (service: never) => unknown },
}))

vi.mock("~/modules/i18n", () => ({
  getI18n: () => (key: string) => key,
  APP_LANGUAGES: [],
  changeAppLanguage: () => {},
}))

vi.mock("~/services/persistence", async () => {
  const { Service } = await import("dioc")
  return {
    PersistenceService: class MockPersistenceService extends Service {
      static readonly ID = "PERSISTENCE_SERVICE"
    },
    STORE_KEYS: {},
  }
})

vi.mock("~/modules/dioc", async () => {
  const { Container } = await import("dioc")
  const fallback = new Container()
  return {
    getService: (service: never) =>
      (holder.container ?? fallback).bind(service),
  }
})

const openRESTTab = (
  service: WorkspaceTabsService,
  saveContext: HoppTabSaveContext
) =>
  service.createNewTab({
    type: "request",
    request: getDefaultRESTRequest(),
    isDirty: false,
    saveContext,
  })

const openGQLTab = (service: GQLTabService, saveContext: HoppGQLSaveContext) =>
  service.createNewTab({
    request: getDefaultGQLRequest(),
    isDirty: false,
    saveContext,
  })

describe("resolveSaveContextOnCollectionReorder", () => {
  let restTabs: WorkspaceTabsService
  let gqlTabs: GQLTabService

  beforeEach(() => {
    const container = new TestContainer()
    holder.container = container as never
    restTabs = container.bind(WorkspaceTabsService)
    gqlTabs = container.bind(GQLTabService)
  })

  afterEach(() => {
    holder.container = null
  })

  describe("REST collection deletion", () => {
    it("shifts root and nested folder paths of subsequent collections", () => {
      const deletedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const rootTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1",
        requestIndex: 0,
      })
      const nestedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0",
        requestIndex: 1,
      })
      const deepNestedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0/2",
        requestIndex: 0,
      })

      // Simulate deleting collection 0 from a 3-collection list (post-removal length = 2)
      resolveSaveContextOnCollectionReorder({
        lastIndex: 0,
        newIndex: -1,
        folderPath: "",
        length: 2,
      })

      expect(
        restTabs.getTabRef(deletedTab.id).value.document.saveContext
      ).toBeNull()
      expect(restTabs.getTabRef(deletedTab.id).value.document.isDirty).toBe(
        true
      )

      expect(
        restTabs.getTabRef(rootTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0",
      })
      expect(
        restTabs.getTabRef(nestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0",
      })
      expect(
        restTabs.getTabRef(deepNestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/2",
      })
    })

    it("does not collide collection index 1 with index 10 when resetting or shifting", () => {
      const col0Tab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 0,
      })
      const col1Tab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1",
        requestIndex: 0,
      })
      const col1NestedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0",
        requestIndex: 0,
      })
      const col10Tab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "10",
        requestIndex: 0,
      })
      const col10NestedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "10/0",
        requestIndex: 1,
      })

      // Simulate deleting collection 1 from 11 collections (post-removal length = 10)
      resolveSaveContextOnCollectionReorder({
        lastIndex: 1,
        newIndex: -1,
        folderPath: "",
        length: 10,
      })

      expect(
        restTabs.getTabRef(col0Tab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0",
      })
      expect(
        restTabs.getTabRef(col1Tab.id).value.document.saveContext
      ).toBeNull()
      expect(
        restTabs.getTabRef(col1NestedTab.id).value.document.saveContext
      ).toBeNull()
      expect(
        restTabs.getTabRef(col10Tab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "9",
      })
      expect(
        restTabs.getTabRef(col10NestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "9/0",
      })
    })

    it("deletes the last collection without modifying earlier collection tabs", () => {
      const col0Tab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const col1Tab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1",
        requestIndex: 0,
      })
      const lastColTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "2/0",
        requestIndex: 0,
      })

      // Delete collection 2 from 3 collections (post-removal length = 2)
      resolveSaveContextOnCollectionReorder({
        lastIndex: 2,
        newIndex: -1,
        folderPath: "",
        length: 2,
      })

      expect(
        restTabs.getTabRef(col0Tab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1",
      })
      expect(
        restTabs.getTabRef(col1Tab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1",
      })
      expect(
        restTabs.getTabRef(lastColTab.id).value.document.saveContext
      ).toBeNull()
      expect(restTabs.getTabRef(lastColTab.id).value.document.isDirty).toBe(
        true
      )
    })

    it("resets REST gql-request tab saveContext and inheritedProperties on collection deletion", () => {
      const gqlInRestTab = restTabs.createNewTab({
        type: "gql-request",
        request: getDefaultGQLRequest(),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0/1",
        },
        inheritedProperties: {
          auth: {
            parentID: "col-0",
            parentName: "Col 0",
            inheritedAuth: { authType: "none", authActive: true },
          },
          headers: [],
          variables: [],
          scripts: [],
        },
      })

      resolveSaveContextOnCollectionReorder({
        lastIndex: 0,
        newIndex: -1,
        folderPath: "",
        length: 1,
      })

      const doc = restTabs.getTabRef(gqlInRestTab.id).value.document
      expect(doc.type).toBe("gql-request")
      if (doc.type === "gql-request") {
        expect(doc.saveContext).toBeNull()
        expect(doc.isDirty).toBe(true)
        expect(doc.inheritedProperties).toBeUndefined()
      }
    })
  })

  describe("REST folder deletion", () => {
    it("resets deleted folder descendants and shifts sibling folders and their descendants", () => {
      const deletedFolderTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const deletedDescendantTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/0",
        requestIndex: 0,
      })
      const siblingTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2",
        requestIndex: 0,
      })
      const siblingDescendantTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2/0",
        requestIndex: 0,
      })
      const index10SiblingTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/10",
        requestIndex: 0,
      })

      resolveSaveContextOnCollectionReorder({
        lastIndex: 1,
        newIndex: -1,
        folderPath: "0",
        length: 10,
      })

      expect(
        restTabs.getTabRef(deletedFolderTab.id).value.document.saveContext
      ).toBeNull()
      expect(
        restTabs.getTabRef(deletedDescendantTab.id).value.document.saveContext
      ).toBeNull()
      expect(
        restTabs.getTabRef(siblingTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1",
      })
      expect(
        restTabs.getTabRef(siblingDescendantTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/0",
      })
      expect(
        restTabs.getTabRef(index10SiblingTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/9",
      })
    })
  })

  describe("GraphQL collection and folder deletion", () => {
    it("shifts remaining GraphQL tabs including nested folders and avoids prefix collisions", () => {
      const col1Tab = openGQLTab(gqlTabs, {
        originLocation: "user-collection",
        folderPath: "1",
        requestIndex: 0,
      })
      const col1NestedTab = openGQLTab(gqlTabs, {
        originLocation: "user-collection",
        folderPath: "1/2",
        requestIndex: 0,
      })
      const col2NestedTab = openGQLTab(gqlTabs, {
        originLocation: "user-collection",
        folderPath: "2/0",
        requestIndex: 1,
      })
      const col10Tab = openGQLTab(gqlTabs, {
        originLocation: "user-collection",
        folderPath: "10",
        requestIndex: 0,
      })

      // Delete GraphQL collection 1 from 11 collections (post-removal length = 10)
      resolveSaveContextOnCollectionReorder(
        {
          lastIndex: 1,
          newIndex: -1,
          folderPath: "",
          length: 10,
        },
        "remove",
        "graphql"
      )

      expect(
        gqlTabs.getTabRef(col1Tab.id).value.document.saveContext
      ).toBeNull()
      expect(gqlTabs.getTabRef(col1Tab.id).value.document.isDirty).toBe(true)
      expect(
        gqlTabs.getTabRef(col1NestedTab.id).value.document.saveContext
      ).toBeNull()
      expect(
        gqlTabs.getTabRef(col2NestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/0",
      })
      expect(
        gqlTabs.getTabRef(col10Tab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "9",
      })
    })

    it("shifts GraphQL sibling folder paths and nested descendants on folder deletion", () => {
      const deletedFolderTab = openGQLTab(gqlTabs, {
        originLocation: "user-collection",
        folderPath: "0/0",
        requestIndex: 0,
      })
      const siblingNestedTab = openGQLTab(gqlTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/2",
        requestIndex: 0,
      })

      resolveSaveContextOnCollectionReorder(
        {
          lastIndex: 0,
          newIndex: -1,
          folderPath: "0",
          length: 1,
        },
        "remove",
        "graphql"
      )

      expect(
        gqlTabs.getTabRef(deletedFolderTab.id).value.document.saveContext
      ).toBeNull()
      expect(
        gqlTabs.getTabRef(siblingNestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/2",
      })
    })
  })

  describe("drop and reorder behavior", () => {
    it("does not reset moved folder tabs on drop and shifts later siblings once", () => {
      const movedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/0",
        requestIndex: 0,
      })
      const laterSiblingTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2/1",
        requestIndex: 0,
      })

      resolveSaveContextOnCollectionReorder(
        {
          lastIndex: 1,
          newIndex: -1,
          folderPath: "0",
          length: 2,
        },
        "drop"
      )

      expect(
        restTabs.getTabRef(movedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/0",
      })
      expect(
        restTabs.getTabRef(laterSiblingTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/1",
      })
    })

    it("remaps nested paths exactly once when reordering collections", () => {
      const col0NestedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const col1NestedTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0/2",
        requestIndex: 0,
      })

      // Move collection 0 to before index 2 (i.e. into index 1, swapping 0 and 1)
      resolveSaveContextOnCollectionReorder({
        lastIndex: 0,
        newIndex: 2,
        folderPath: "",
      })

      expect(
        restTabs.getTabRef(col0NestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/1",
      })
      expect(
        restTabs.getTabRef(col1NestedTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/2",
      })
    })

    it("handles multi-step forward collection reorder (including drop at end) with nested folders", () => {
      const col0Nested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const col1Nested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0",
        requestIndex: 0,
      })
      const col2Nested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "2/3/1",
        requestIndex: 0,
      })

      // Move collection 0 to the end of a 3-collection list (destination length = 3 -> newIndex = 2)
      resolveSaveContextOnCollectionReorder({
        lastIndex: 0,
        newIndex: 3,
        folderPath: "",
      })

      expect(
        restTabs.getTabRef(col0Nested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "2/1",
      })
      expect(
        restTabs.getTabRef(col1Nested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0",
      })
      expect(
        restTabs.getTabRef(col2Nested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/3/1",
      })
    })

    it("handles backward collection reorder with nested folders", () => {
      const col0Nested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2",
        requestIndex: 0,
      })
      const col1Nested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0",
        requestIndex: 0,
      })
      const col2Nested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "2/1/4",
        requestIndex: 0,
      })

      // Move collection 2 backward to index 0
      resolveSaveContextOnCollectionReorder({
        lastIndex: 2,
        newIndex: 0,
        folderPath: "",
      })

      expect(
        restTabs.getTabRef(col2Nested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/4",
      })
      expect(
        restTabs.getTabRef(col0Nested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/2",
      })
      expect(
        restTabs.getTabRef(col1Nested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "2/0",
      })
    })

    it("reorders folders inside a nested parent without affecting other parents", () => {
      const folder0Descendant = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/0/1",
        requestIndex: 0,
      })
      const folder1Descendant = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/0",
        requestIndex: 0,
      })
      const otherCollectionTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "1/0/1",
        requestIndex: 0,
      })

      // Move folder 0/0 to before 0/2 (swapping 0/0 and 0/1)
      resolveSaveContextOnCollectionReorder({
        lastIndex: 0,
        newIndex: 2,
        folderPath: "0",
      })

      expect(
        restTabs.getTabRef(folder0Descendant.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/1",
      })
      expect(
        restTabs.getTabRef(folder1Descendant.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/0",
      })
      expect(
        restTabs.getTabRef(otherCollectionTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/0/1",
      })
    })

    it("does not collide 0/1 with 0/10 when updating moved folder saveContext", () => {
      const movedFolderTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const movedDescendantTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/2",
        requestIndex: 0,
      })
      const sibling10Tab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/10",
        requestIndex: 0,
      })
      const sibling10DescendantTab = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/10/0",
        requestIndex: 0,
      })

      updateSaveContextForAffectedRequests("0/1", "1/0")

      expect(
        restTabs.getTabRef(movedFolderTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/0",
      })
      expect(
        restTabs.getTabRef(movedDescendantTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "1/0/2",
      })
      expect(
        restTabs.getTabRef(sibling10Tab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/10",
      })
      expect(
        restTabs.getTabRef(sibling10DescendantTab.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/10/0",
      })
    })

    it("moves a folder with multiple nested tabs in one pass without double-remapping sibling tabs", () => {
      const movedRoot = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const movedNested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/0",
        requestIndex: 0,
      })
      const movedDeep = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/2/3",
        requestIndex: 1,
      })
      const sibling = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2",
        requestIndex: 0,
      })
      const siblingNested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2/0",
        requestIndex: 0,
      })
      const destExisting = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/0/0",
        requestIndex: 0,
      })

      // Move 0/1 into 0/0 (becoming 0/0/1), while 0/2 shifts to 0/1 (post-move length = 2)
      resolveSaveContextOnFolderDrop({
        lastIndex: 1,
        folderPath: "0",
        length: 2,
        oldFolderPath: "0/1",
        newFolderPath: "0/0/1",
      })

      expect(
        restTabs.getTabRef(movedRoot.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/1",
      })
      expect(
        restTabs.getTabRef(movedNested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/1/0",
      })
      expect(
        restTabs.getTabRef(movedDeep.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/1/2/3",
      })
      expect(
        restTabs.getTabRef(sibling.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1",
      })
      expect(
        restTabs.getTabRef(siblingNested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/0",
      })
      expect(
        restTabs.getTabRef(destExisting.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/0/0",
      })
    })

    it("updates exact and descendant team-collection paths without matching 0/10 or middle occurrences", () => {
      const exactTeamTab = openRESTTab(restTabs, {
        originLocation: "team-collection",
        requestID: "req-1",
        collectionID: "0/1",
      })
      const descendantTeamTab = openRESTTab(restTabs, {
        originLocation: "team-collection",
        requestID: "req-2",
        collectionID: "0/1/2",
      })
      const prefixCollisionTeamTab = openRESTTab(restTabs, {
        originLocation: "team-collection",
        requestID: "req-3",
        collectionID: "0/10",
      })
      const middleOccurrenceTeamTab = openRESTTab(restTabs, {
        originLocation: "team-collection",
        requestID: "req-4",
        collectionID: "9/0/1",
      })

      updateSaveContextForAffectedRequests("0/1", "2/0")

      expect(
        restTabs.getTabRef(exactTeamTab.id).value.document.saveContext
      ).toMatchObject({
        collectionID: "2/0",
      })
      expect(
        restTabs.getTabRef(descendantTeamTab.id).value.document.saveContext
      ).toMatchObject({
        collectionID: "2/0/2",
      })
      expect(
        restTabs.getTabRef(prefixCollisionTeamTab.id).value.document.saveContext
      ).toMatchObject({
        collectionID: "0/10",
      })
      expect(
        restTabs.getTabRef(middleOccurrenceTeamTab.id).value.document
          .saveContext
      ).toMatchObject({
        collectionID: "9/0/1",
      })
    })

    it("resolves post-move destination path when dropping into a later sibling or its descendant", () => {
      // Later sibling under same parent: 0/1 -> 0/2 shifts destination to 0/1
      expect(resolvePostMoveDestinationPath("0/1", "0/2")).toBe("0/1")
      // Nested folder inside a later sibling: 0/0 -> 0/2/3 shifts segment at depth 1
      expect(resolvePostMoveDestinationPath("0/0", "0/2/3")).toBe("0/1/3")
      // Multi-level nested destination inside a later sibling: only affected segment shifts
      expect(resolvePostMoveDestinationPath("0/1", "0/3/2/4")).toBe("0/2/2/4")
      // Root collection moved into later root collection: 0 -> 2 shifts to 1
      expect(resolvePostMoveDestinationPath("0", "2")).toBe("1")
      // Earlier sibling, unrelated branch, or parent stay unchanged
      expect(resolvePostMoveDestinationPath("0/2", "0/0")).toBe("0/0")
      expect(resolvePostMoveDestinationPath("0/1", "1/0")).toBe("1/0")
      expect(resolvePostMoveDestinationPath("0/1", "0")).toBe("0")
    })

    it("maps moved folder tabs to the post-move destination index when dropped into a later sibling", () => {
      // Collection 0 has folders: 0/0, 0/1 (moved), 0/2 (destination, which already has 1 folder 0/2/0)
      const movedRoot = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1",
        requestIndex: 0,
      })
      const movedNested = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/1/0",
        requestIndex: 0,
      })
      const destExistingChild = openRESTTab(restTabs, {
        originLocation: "user-collection",
        folderPath: "0/2/0",
        requestIndex: 0,
      })

      // After moveRESTFolder("0/1", "0/2"), old 0/2 is now at 0/1, its existing child is 0/1/0,
      // and the moved folder is appended at index 1 inside it -> 0/1/1
      const postMoveDest = resolvePostMoveDestinationPath("0/1", "0/2")
      const newFolderPath = `${postMoveDest}/1`

      resolveSaveContextOnFolderDrop({
        lastIndex: 1,
        folderPath: "0",
        length: 2,
        oldFolderPath: "0/1",
        newFolderPath,
      })

      expect(
        restTabs.getTabRef(movedRoot.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/1",
      })
      expect(
        restTabs.getTabRef(movedNested.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/1/0",
      })
      expect(
        restTabs.getTabRef(destExistingChild.id).value.document.saveContext
      ).toMatchObject({
        folderPath: "0/1/0",
      })
    })
  })
})
