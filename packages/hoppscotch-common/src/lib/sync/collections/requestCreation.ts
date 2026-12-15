import { generateUniqueRefId } from "@hoppscotch/data"

type Request = { id?: string; _ref_id?: string; name: string }
type Payload = { name: string; wire: string }
type PendingRequest = {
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
  ) => Promise<unknown>
) {
  const pending = new Map<string, PendingRequest>()

  const run = (request: Request, entry: PendingRequest) => {
    entry.operation = (async () => {
      let id = request.id
      try {
        if (!id) {
          const payload = entry.latest
          const createdID = await create(
            payload.name,
            payload.wire,
            entry.serverCollectionID
          )
          id = reconcile(entry.collectionID, request, createdID)
          if (!id) return
          if (createdID) entry.sent = payload
        }

        // Save only dispatched edits, not unsaved changes to the tab object.
        while (
          entry.collectionID !== entry.serverCollectionID ||
          entry.latest.wire !== entry.sent.wire
        ) {
          if (entry.collectionID !== entry.serverCollectionID) {
            const destinationID = entry.collectionID
            await move(entry.serverCollectionID, destinationID, id)
            entry.serverCollectionID = destinationID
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
          id ||
          (entry.collectionID === entry.serverCollectionID &&
            entry.latest.wire === entry.sent.wire)
        ) {
          pending.delete(getKey(entry.collectionID, request._ref_id))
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
    request: Request
  ) => {
    const key = getKey(sourceCollectionID, request._ref_id)
    const entry = pending.get(key)
    if (!entry) return false

    pending.delete(key)
    entry.collectionID = destinationCollectionID
    pending.set(getKey(destinationCollectionID, request._ref_id), entry)
    return true
  }

  const getCurrentCollectionID = (collectionID: string, refID?: string) => {
    for (const [key, entry] of pending) {
      if (
        entry.serverCollectionID === collectionID &&
        key === getKey(entry.collectionID, refID)
      ) {
        return entry.collectionID
      }
    }
    return collectionID
  }

  return Object.assign(sync, { onCreated, onMoved, getCurrentCollectionID })
}
