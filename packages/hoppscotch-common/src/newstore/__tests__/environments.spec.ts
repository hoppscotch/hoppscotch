import { beforeEach, describe, expect, it } from "vitest"
import { getService } from "~/modules/dioc"
import { aggregateEnvsWithCurrentValue$ } from "~/newstore/environments"
import { CurrentValueService } from "~/services/current-environment-value.service"

describe("aggregateEnvsWithCurrentValue$", () => {
  beforeEach(() => {
    getService(CurrentValueService).environments.clear()
  })

  it("emits once when many environments are restored together", async () => {
    const service = getService(CurrentValueService)
    const emissions: number[] = []
    const subscription = aggregateEnvsWithCurrentValue$.subscribe((envs) =>
      emissions.push(envs.length)
    )

    const state: Record<
      string,
      Array<{
        key: string
        currentValue: string
        varIndex: number
        isSecret: boolean
      }>
    > = {}
    for (let i = 0; i < 25; i++) {
      state[`env${i}`] = [
        {
          key: "probe",
          currentValue: `value${i}`,
          varIndex: 0,
          isSecret: false,
        },
      ]
    }
    emissions.length = 0
    service.loadEnvironmentsFromPersistedState(state)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(emissions).toHaveLength(1)
    subscription.unsubscribe()
  })
})
