import { generateUniqueRefId } from "@hoppscotch/data"

type Request = { id?: string; _ref_id?: string; name: string }
type Payload = { name: string; wire: string }
type PendingRequest = {
  id?: string
  request: Request
  createdRefID?: string
  latest: Payload
  sent: Payload
  collectionID: string
  serverCollectionID: string
  operation?: Promise<void>
}

const getKey = (collectionID: string, refID?: string) =>
  JSON.stringify([collectionID, refID])

export function createRequestSynchronizer(
  create: (
    name: string,
    wire: string,
    collectionID: string
  ) => Promise<string | undefined>,
  update: (id: string, name: string, wire: string) => Promise<unknown>,
  reconcile: (
    collectionID: string,
    request: Request,
    id?: string
  ) => string | undefined,
  move: (
    sourceCollectionID: string,
    destinationCollectionID: string,
    id: string
  ) => Promise<boolean>
) {
  const pending = new Map<string, PendingRequest>()

  const run = (request: Request, entry: PendingRequest) => {
    entry.request = request
    entry.operation = (async () => {
      let id = request.id
      let failedDestinationID: string | undefined
      const shouldMove = () =>
        entry.collectionID !== entry.serverCollectionID &&
        entry.collectionID !== failedDestinationID
      try {
        if (!id) {
          const payload = entry.latest
          entry.createdRefID = request._ref_id
          const createdID = await create(
            payload.name,
            payload.wire,
            entry.serverCollectionID
          )
          id = reconcile(entry.collectionID, entry.request, createdID)
          if (!id) return
          if (createdID) entry.sent = payload
        }
        entry.id = id

        // Save only dispatched edits, not unsaved changes to the tab object.
        while (shouldMove() || entry.latest.wire !== entry.sent.wire) {
          if (shouldMove()) {
            const destinationID = entry.collectionID
            if (await move(entry.serverCollectionID, destinationID, id)) {
              entry.serverCollectionID = destinationID
            } else {
              failedDestinationID = destinationID
            }
            continue
          }
          const payload = entry.latest
          const wire = JSON.stringify({ ...JSON.parse(payload.wire), id })
          await update(id, payload.name, wire)
          entry.sent = payload
        }
      } finally {
        entry.operation = undefined
        // A late creation event can still supply the missing server ID.
        if (
          entry.collectionID === entry.serverCollectionID &&
          (id || entry.latest.wire === entry.sent.wire)
        ) {
          pending.delete(getKey(entry.collectionID, entry.request._ref_id))
        }
      }
    })()
    return entry.operation
  }

  const sync = async (collectionID: string, request: Request) => {
    request._ref_id ||= generateUniqueRefId("req")
    const key = getKey(collectionID, request._ref_id)
    const payload = { name: request.name, wire: JSON.stringify(request) }
    const existing = pending.get(key)

    if (existing) {
      existing.latest = payload
      return existing.operation ?? run(request, existing)
    }

    if (request.id) {
      await update(request.id, payload.name, payload.wire)
      return
    }

    const entry: PendingRequest = {
      request,
      latest: payload,
      sent: payload,
      collectionID,
      serverCollectionID: collectionID,
    }
    pending.set(key, entry)
    return run(request, entry)
  }

  const onCreated = (collectionID: string, request: Request) => {
    const entry = pending.get(getKey(collectionID, request._ref_id))
    if (request.id && entry && !entry.operation) {
      return run(request, entry)
    }
  }

  const onMoved = (
    sourceCollectionID: string,
    destinationCollectionID: string,
    destinationRequests: Request[],
    onRefChanged: (refID: string) => void
  ) => {
    const request = destinationRequests.at(-1)
    if (!request) return false

    const key = getKey(sourceCollectionID, request._ref_id)
    const entry = pending.get(key)
    if (!entry) return false

    pending.delete(key)
    if (
      pending.has(getKey(destinationCollectionID, request._ref_id)) ||
      destinationRequests.some(
        (other) => other !== request && other._ref_id === request._ref_id
      )
    ) {
      const refID = generateUniqueRefId("req")
      request._ref_id = refID
      entry.latest = {
        ...entry.latest,
        wire: JSON.stringify({
          ...JSON.parse(entry.latest.wire),
          _ref_id: refID,
        }),
      }
      onRefChanged(refID)
    }
    entry.request = request
    entry.collectionID = destinationCollectionID
    pending.set(getKey(destinationCollectionID, request._ref_id), entry)
    if (entry.id && !entry.operation) void run(request, entry)
    return true
  }

  const findCreating = (collectionID: string, refID?: string) =>
    [...pending.values()].filter(
      (entry) =>
        !entry.id &&
        entry.serverCollectionID === collectionID &&
        entry.createdRefID === refID
    )

  return Object.assign(sync, { onCreated, onMoved, findCreating })
}
