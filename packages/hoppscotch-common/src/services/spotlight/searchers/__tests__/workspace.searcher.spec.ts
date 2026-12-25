import * as E from "fp-ts/Either"
import { TestContainer } from "dioc/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { nextTick, ref } from "vue"
import { platform } from "~/platform"
import { WorkspaceService } from "~/services/workspace.service"
import { SpotlightService } from "../.."
import { SwitchWorkspaceSpotlightSearcherService } from "../workspace.searcher"

vi.mock("~/modules/i18n", () => ({
  __esModule: true,
  getI18n: () => (x: string) => x,
}))

vi.mock("~/platform", () => ({
  platform: {
    auth: { getCurrentUser: vi.fn(() => ({ uid: "user" })) },
    backend: { getUserTeams: vi.fn() },
  },
}))

const teams = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    id: `${from + i}`,
    name: `Team ${from + i}`,
  }))

const flush = () => new Promise((resolve) => setTimeout(resolve))

const createSession = () => {
  const container = new TestContainer()
  container.bindMock(SpotlightService, { registerSearcher: vi.fn() })
  container.bindMock(WorkspaceService, {
    currentWorkspace: ref({ type: "personal" }) as any,
  })
  const query = ref("")
  const [state] = container
    .bind(SwitchWorkspaceSpotlightSearcherService)
    .createSearchSession(query)
  return { query, state }
}

describe("SwitchWorkspaceSpotlightSearcherService", () => {
  beforeEach(() => vi.mocked(platform.backend.getUserTeams).mockReset())

  it("finds teams beyond the first page", async () => {
    vi.mocked(platform.backend.getUserTeams).mockImplementation((async (
      cursor?: string
    ) => E.right({ myTeams: cursor ? teams(11, 12) : teams(1, 10) })) as any)

    const { query, state } = createSession()
    await flush()
    query.value = "Team 12"
    await nextTick()

    expect(platform.backend.getUserTeams).toHaveBeenNthCalledWith(2, "10")
    expect(state.value.results.map((r) => r.id)).toContain("workspace-12")
  })

  it("finds a team when the query was typed before the teams loaded", async () => {
    vi.mocked(platform.backend.getUserTeams).mockImplementation((async () => {
      await flush()
      return E.right({ myTeams: teams(1, 3) })
    }) as any)

    const { query, state } = createSession()
    query.value = "Team 3"
    await nextTick()
    expect(state.value.results).toEqual([])

    await flush()
    expect(state.value.results.map((r) => r.id)).toContain("workspace-3")
  })

  it("keeps the teams already fetched when a later page fails", async () => {
    vi.mocked(platform.backend.getUserTeams)
      .mockResolvedValueOnce(E.right({ myTeams: teams(1, 10) }) as any)
      .mockResolvedValueOnce(E.left({ type: "network_error" }) as any)

    const { query, state } = createSession()
    await flush()
    query.value = "Team 3"
    await nextTick()

    expect(platform.backend.getUserTeams).toHaveBeenCalledTimes(2)
    expect(state.value.results.map((r) => r.id)).toContain("workspace-3")
  })
})
