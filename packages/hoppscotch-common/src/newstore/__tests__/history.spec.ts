import { afterEach, describe, expect, test, vi } from "vitest"
import { Subject } from "rxjs"
import { getDefaultGQLRequest, getDefaultRESTRequest } from "@hoppscotch/data"

vi.mock("~/helpers/RequestRunner", () => ({
  executedResponses$: new Subject(),
}))

import {
  HISTORY_LIMIT,
  addGraphqlHistoryEntry,
  addRESTHistoryEntry,
  graphqlHistoryStore,
  makeGQLHistoryEntry,
  makeRESTHistoryEntry,
  restHistoryStore,
  setGraphqlHistoryEntries,
  setRESTHistoryEntries,
  toggleRESTHistoryEntryStar,
} from "../history"

const restEntry = (endpoint: string, star = false) =>
  makeRESTHistoryEntry({
    request: { ...getDefaultRESTRequest(), endpoint },
    responseMeta: { duration: null, statusCode: null },
    star,
  })

const gqlEntry = (url: string, star = false) =>
  makeGQLHistoryEntry({
    request: { ...getDefaultGQLRequest(), url },
    response: "",
    star,
  })

describe("history limit", () => {
  afterEach(() => {
    setRESTHistoryEntries([])
    setGraphqlHistoryEntries([])
  })

  test("REST history drops the oldest entry past the limit", () => {
    for (let i = 0; i <= HISTORY_LIMIT; i++)
      addRESTHistoryEntry(restEntry(`/${i}`))

    const endpoints = restHistoryStore.value.state.map(
      (e) => e.request.endpoint
    )
    expect(endpoints).toHaveLength(HISTORY_LIMIT)
    expect(endpoints[0]).toBe(`/${HISTORY_LIMIT}`)
    expect(endpoints).not.toContain("/0")
  })

  test("REST history keeps a starred entry when newer requests reach the limit", () => {
    const entry = restEntry("/starred")
    addRESTHistoryEntry(entry)
    toggleRESTHistoryEntryStar(entry)
    for (let i = 0; i < HISTORY_LIMIT; i++)
      addRESTHistoryEntry(restEntry(`/${i}`))

    const state = restHistoryStore.value.state
    expect(state).toHaveLength(HISTORY_LIMIT)
    expect(state.filter((e) => e.star).map((e) => e.request.endpoint)).toEqual([
      "/starred",
    ])
    expect(state[0].request.endpoint).toBe(`/${HISTORY_LIMIT - 1}`)
    expect(state.map((e) => e.request.endpoint)).not.toContain("/0")
  })

  test("REST history keeps all stars and only the latest request at the star limit", () => {
    const starred = Array.from({ length: HISTORY_LIMIT }, (_, i) =>
      restEntry(`/s${i}`, true)
    )
    setRESTHistoryEntries(starred)
    addRESTHistoryEntry(restEntry("/previous"))
    addRESTHistoryEntry(restEntry("/new"))

    const state = restHistoryStore.value.state
    expect(state).toHaveLength(HISTORY_LIMIT + 1)
    expect(state.slice(1)).toEqual(starred)
    expect(state[0].request.endpoint).toBe("/new")
  })

  test("GraphQL history keeps a starred entry when newer requests reach the limit", () => {
    addGraphqlHistoryEntry(gqlEntry("https://example.test/starred", true))
    for (let i = 0; i < HISTORY_LIMIT; i++)
      addGraphqlHistoryEntry(gqlEntry(`https://example.test/${i}`))

    const state = graphqlHistoryStore.value.state
    expect(state).toHaveLength(HISTORY_LIMIT)
    expect(state.filter((e) => e.star).map((e) => e.request.url)).toEqual([
      "https://example.test/starred",
    ])
  })
})
