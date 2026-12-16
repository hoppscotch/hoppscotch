import { HoppCollection } from "@hoppscotch/data"
import { getAffectedIndexes } from "./affectedIndex"
import { GetSingleRequestDocument } from "../backend/graphql"
import { runGQLQuery } from "../backend/GQLClient"
import * as E from "fp-ts/Either"
import { getService } from "~/modules/dioc"
import { WorkspaceTabsService } from "~/services/tab/workspace-tabs"
import { GQLTabService } from "~/services/tab/graphql"
import { TeamCollectionsService } from "~/services/team-collection.service"
import { cascadeParentCollectionForProperties } from "~/newstore/collections"
import { stripClientLocalValuesForWire } from "../clientLocalVariables"
import { CollectionDataProps } from "../backend/helpers"
import { CollectionFolder } from "../backend/queries/PublishedDocs"

const isSameOrDescendantPath = (path: string, target: string) =>
  path === target || path.startsWith(`${target}/`)

const remapAffectedPath = (
  folderPath: string,
  affectedPaths: Map<string, string>
): string | null => {
  for (const [oldPath, newPath] of affectedPaths) {
    if (isSameOrDescendantPath(folderPath, oldPath)) {
      return `${newPath}${folderPath.slice(oldPath.length)}`
    }
  }
  return null
}

function buildAffectedPaths(
  payload: {
    lastIndex: number
    newIndex: number
    folderPath: string
    length?: number
  },
  type: "remove" | "drop",
  collectionType: "rest" | "graphql"
): Map<string, string> | null {
  const { lastIndex, folderPath, length } = payload
  let { newIndex } = payload

  if (newIndex > lastIndex) newIndex-- // there is a issue when going down? better way to resolve this?
  if (lastIndex === newIndex) return null

  const affectedIndexes = getAffectedIndexes(
    lastIndex,
    newIndex === -1 ? length! : newIndex
  )

  if (newIndex === -1) {
    // if (newIndex === -1) remove it from the map because it will be deleted
    affectedIndexes.delete(lastIndex)
    // when collection deleted opened requests from that collection be affected
    if (type === "remove") {
      resetSaveContextForAffectedRequests(
        folderPath ? `${folderPath}/${lastIndex}` : lastIndex.toString(),
        collectionType
      )
    }
  }

  // add folder path as prefix to the affected indexes
  const affectedPaths = new Map<string, string>()
  for (const [key, value] of affectedIndexes) {
    if (folderPath) {
      affectedPaths.set(`${folderPath}/${key}`, `${folderPath}/${value}`)
    } else {
      affectedPaths.set(key.toString(), value.toString())
    }
  }

  return affectedPaths
}

/**
 * Resolve save context on reorder
 */
export function resolveSaveContextOnCollectionReorder(
  payload: {
    lastIndex: number
    newIndex: number
    folderPath: string
    length?: number // better way to do this? now it could be undefined
  },
  type: "remove" | "drop" = "remove",
  collectionType: "rest" | "graphql" = "rest"
) {
  const affectedPaths = buildAffectedPaths(payload, type, collectionType)
  if (!affectedPaths) return

  const tabService =
    collectionType === "rest"
      ? getService(WorkspaceTabsService)
      : getService(GQLTabService)

  const tabs = tabService.getTabsRefTo((tab) => {
    if ("type" in tab.document && tab.document.type === "test-runner")
      return false
    return (
      tab.document.saveContext?.originLocation === "user-collection" &&
      remapAffectedPath(tab.document.saveContext.folderPath, affectedPaths) !==
        null
    )
  })

  for (const tab of tabs) {
    if (
      !(
        "type" in tab.value.document &&
        tab.value.document.type === "test-runner"
      ) &&
      tab.value.document.saveContext?.originLocation === "user-collection"
    ) {
      const newPath = remapAffectedPath(
        tab.value.document.saveContext.folderPath,
        affectedPaths
      )
      if (newPath !== null) {
        tab.value.document.saveContext.folderPath = newPath
      }
    }
  }
}

const isValidIndexPath = (parts: string[]) =>
  parts.length > 0 && parts.every((part) => /^\d+$/.test(part))

/**
 * Compute a destination folder's post-move path after removing `draggedPath`
 * from its parent. Only shifts when `destinationPath` is (or lies inside) a
 * later sibling under the same parent as `draggedPath`.
 */
export function resolvePostMoveDestinationPath(
  draggedPath: string,
  destinationPath: string
): string {
  const draggedParts = draggedPath.split("/")
  const destParts = destinationPath.split("/")

  if (!isValidIndexPath(draggedParts) || !isValidIndexPath(destParts)) {
    return destinationPath
  }

  const depth = draggedParts.length - 1
  const draggedIndex = Number(draggedParts[depth])
  const parentPath = draggedParts.slice(0, depth).join("/")

  if (
    destParts.length > depth &&
    destParts.slice(0, depth).join("/") === parentPath &&
    Number(destParts[depth]) > draggedIndex
  ) {
    destParts[depth] = String(Number(destParts[depth]) - 1)
    return destParts.join("/")
  }

  return destinationPath
}

/**
 * Resolve save context in a single pass when a folder is dropped into another
 * collection/folder, preventing sibling shifts from colliding with the moved
 * folder's original path.
 */
export function resolveSaveContextOnFolderDrop(payload: {
  lastIndex: number
  folderPath: string
  length: number
  oldFolderPath: string
  newFolderPath: string
}) {
  const { lastIndex, folderPath, length, oldFolderPath, newFolderPath } =
    payload
  const affectedPaths = buildAffectedPaths(
    { lastIndex, newIndex: -1, folderPath, length },
    "drop",
    "rest"
  )

  const tabService = getService(WorkspaceTabsService)
  const tabs = tabService.getTabsRefTo((tab) => {
    if (tab.document.type === "test-runner") return false
    if (tab.document.saveContext?.originLocation !== "user-collection")
      return false
    const path = tab.document.saveContext.folderPath
    return (
      isSameOrDescendantPath(path, oldFolderPath) ||
      (affectedPaths !== null &&
        remapAffectedPath(path, affectedPaths) !== null)
    )
  })

  for (const tab of tabs) {
    if (
      tab.value.document.type === "test-runner" ||
      tab.value.document.saveContext?.originLocation !== "user-collection"
    ) {
      continue
    }

    const originalPath = tab.value.document.saveContext.folderPath
    if (isSameOrDescendantPath(originalPath, oldFolderPath)) {
      tab.value.document.saveContext = {
        ...tab.value.document.saveContext,
        folderPath: `${newFolderPath}${originalPath.slice(oldFolderPath.length)}`,
      }
    } else if (affectedPaths !== null) {
      const shiftedPath = remapAffectedPath(originalPath, affectedPaths)
      if (shiftedPath !== null) {
        tab.value.document.saveContext = {
          ...tab.value.document.saveContext,
          folderPath: shiftedPath,
        }
      }
    }
  }
}

/**
 * Helper to transform team collection IDs when folders move and trim leading slashes.
 * @param currentID Current collection ID
 * @param oldPath Old collection path
 * @param newPath New collection path
 * @returns Updated collection ID
 */
const updateCollectionIDPath = (
  currentID: string | undefined,
  oldPath: string,
  newPath: string | null
): string | undefined => {
  if (!currentID || !isSameOrDescendantPath(currentID, oldPath))
    return currentID
  const replaced = `${newPath ?? ""}${currentID.slice(oldPath.length)}`
  return replaced.replace(/^\/+/, "")
}

/**
 * Returns the last folder path from the given path.
 *  * @param path Path can be folder path or collection path
 * @returns Get the last folder path from the given path
 */
const getLastParentFolderPath = (path?: string) => {
  if (!path) return ""
  const pathArray = path.split("/")
  return pathArray[pathArray.length - 1] ?? ""
}

/**
 * Resolve save context for affected requests on drop folder
 * @param oldFolderPath Old folder path
 * @param newFolderPath New folder path
 */
export function updateSaveContextForAffectedRequests(
  oldFolderPath: string,
  newFolderPath: string | null
) {
  const tabService = getService(WorkspaceTabsService)
  const tabs = tabService.getTabsRefTo((tab) => {
    if (tab.document.type === "test-runner") return false

    return tab.document.saveContext?.originLocation === "user-collection"
      ? isSameOrDescendantPath(
          tab.document.saveContext.folderPath,
          oldFolderPath
        )
      : tab.document.saveContext?.originLocation === "team-collection"
        ? Boolean(
            tab.document.saveContext.collectionID &&
            isSameOrDescendantPath(
              tab.document.saveContext.collectionID,
              oldFolderPath
            )
          )
        : false
  })

  for (const tab of tabs) {
    if (tab.value.document.type === "test-runner") continue

    if (
      tab.value.document.saveContext?.originLocation === "user-collection" &&
      newFolderPath
    ) {
      const originalPath = tab.value.document.saveContext.folderPath
      tab.value.document.saveContext = {
        ...tab.value.document.saveContext,
        folderPath: `${newFolderPath}${originalPath.slice(oldFolderPath.length)}`,
      }
    } else if (
      tab.value.document.saveContext?.originLocation === "team-collection"
    ) {
      tab.value.document.saveContext = {
        ...tab.value.document.saveContext,
        collectionID: updateCollectionIDPath(
          tab.value.document.saveContext.collectionID,
          oldFolderPath,
          newFolderPath
        ),
      }
    }
  }
}

export function updateInheritedPropertiesForAffectedRequests(
  path: string,
  type: "rest" | "graphql"
) {
  const tabService =
    type === "rest"
      ? getService(WorkspaceTabsService)
      : getService(GQLTabService)
  const teamCollectionService = getService(TeamCollectionsService)

  const effectedTabs = tabService.getTabsRefTo((tab) => {
    if ("type" in tab.document && tab.document.type === "test-runner")
      return false
    const saveContext = tab.document.saveContext

    const saveContextPath =
      saveContext?.originLocation === "team-collection"
        ? saveContext.collectionID
        : saveContext?.folderPath

    return (
      (saveContextPath?.startsWith(path) ||
        getLastParentFolderPath(saveContextPath) ===
          getLastParentFolderPath(path)) ??
      false
    )
  })

  effectedTabs.forEach((tab) => {
    if (
      "type" in tab.value.document &&
      tab.value.document.type === "test-runner"
    )
      return
    if (!("inheritedProperties" in tab.value.document)) return

    if (
      tab.value.document.saveContext?.originLocation === "team-collection" &&
      tab.value.document.inheritedProperties
    ) {
      tab.value.document.inheritedProperties =
        teamCollectionService.cascadeParentCollectionForProperties(
          tab.value.document.saveContext.collectionID!
        )
    }

    if (
      tab.value.document.saveContext?.originLocation === "user-collection" &&
      tab.value.document.inheritedProperties
    ) {
      tab.value.document.inheritedProperties =
        cascadeParentCollectionForProperties(
          tab.value.document.saveContext.folderPath,
          type
        )
    }
  })
}

function resetSaveContextForAffectedRequests(
  folderPath: string,
  type: "rest" | "graphql" = "rest"
) {
  const tabService =
    type === "rest"
      ? getService(WorkspaceTabsService)
      : getService(GQLTabService)
  const tabs = tabService.getTabsRefTo((tab) => {
    if ("type" in tab.document && tab.document.type === "test-runner")
      return false
    return (
      tab.document.saveContext?.originLocation === "user-collection" &&
      isSameOrDescendantPath(tab.document.saveContext.folderPath, folderPath)
    )
  })

  for (const tab of tabs) {
    if (
      "type" in tab.value.document &&
      tab.value.document.type === "test-runner"
    )
      continue
    tab.value.document.saveContext = null
    tab.value.document.isDirty = true

    if ("type" in tab.value.document) {
      if (tab.value.document.type === "request") {
        // since the request is deleted, we need to remove the saved responses as well
        tab.value.document.request.responses = {}

        // remove inherited properties
        tab.value.document.inheritedProperties = undefined
      } else if (tab.value.document.type === "gql-request") {
        // GQL requests have no saved responses; just drop inherited properties
        tab.value.document.inheritedProperties = undefined
      }
    } else if ("inheritedProperties" in tab.value.document) {
      tab.value.document.inheritedProperties = undefined
    }
  }
}

/**
 * Reset save context to null if requests are deleted from the team collection or its folder
 * only runs when collection or folder is deleted
 */
export async function resetTeamRequestsContext() {
  const tabService = getService(WorkspaceTabsService)
  const tabs = tabService.getTabsRefTo((tab) => {
    if (tab.document.type === "test-runner") return false
    return tab.document.saveContext?.originLocation === "team-collection"
  })

  for (const tab of tabs) {
    if (tab.value.document.type === "test-runner") return
    if (tab.value.document.saveContext?.originLocation === "team-collection") {
      const data = await runGQLQuery({
        query: GetSingleRequestDocument,
        variables: { requestID: tab.value.document.saveContext.requestID },
      })

      if (E.isRight(data) && data.right.request === null) {
        tab.value.document.saveContext = null
        tab.value.document.isDirty = true

        if (tab.value.document.type === "request") {
          // since the request is deleted, we need to remove the saved responses as well
          tab.value.document.request.responses = {}

          // remove inherited properties
          tab.value.document.inheritedProperties = undefined
        } else if (tab.value.document.type === "gql-request") {
          // GQL requests have no saved responses; just drop inherited properties
          tab.value.document.inheritedProperties = undefined
        }
      }
    }
  }
}

export function getFoldersByPath(
  collections: HoppCollection[],
  path: string
): HoppCollection[] {
  if (!path) return collections

  // path will be like this "0/0/1" these are the indexes of the folders
  const pathArray = path.split("/").map((index) => parseInt(index))
  let currentCollection = collections[pathArray[0]]

  if (pathArray.length === 1) {
    return currentCollection.folders
  }

  for (let i = 1; i < pathArray.length; i++) {
    const folder = currentCollection.folders[pathArray[i]]
    if (folder) currentCollection = folder
  }

  return currentCollection.folders
}

/**
 * Transforms a collection to the format expected by team or personal collections.
 * BE expects CollectionFolder format with a data field containing auth, headers, variables, and description.
 *
 * @param collection The collection to transform
 * @returns The transformed collection
 */
export function transformCollectionForImport(
  collection: HoppCollection
): CollectionFolder {
  const folders = (collection.folders ?? []).map(transformCollectionForImport)

  const data: CollectionDataProps = {
    auth: collection.auth,
    headers: collection.headers,
    variables: stripClientLocalValuesForWire(collection.variables ?? []),
    // Round-trip the local-store key so the team-collection-added handler
    // (`TeamCollectionsService.addCollection`) can migrate the importer's
    // secret entries from this `_ref_id` to the backend-assigned `id`.
    _ref_id: collection._ref_id,
    description: collection.description,
    preRequestScript: collection.preRequestScript ?? "",
    testScript: collection.testScript ?? "",
  }

  const obj: CollectionFolder = {
    name: collection.name,
    folders: folders,
    requests: collection.requests,
    data: JSON.stringify(data),
  }

  if (collection.id) obj.id = collection.id

  return obj
}
