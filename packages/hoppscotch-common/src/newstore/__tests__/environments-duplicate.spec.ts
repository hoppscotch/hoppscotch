import { afterEach, beforeEach, describe, expect, test } from "vitest"

import { getService } from "~/modules/dioc"
import { CurrentValueService } from "~/services/current-environment-value.service"
import { SecretEnvironmentService } from "~/services/secret-environment.service"
import {
  duplicateEnvironment,
  environmentsStore,
  getAggregateEnvsWithCurrentValue,
  setSelectedEnvironmentIndex,
} from "~/newstore/environments"

// The value stores are module-scoped singletons — drop everything a test
// stored so no state leaks into the next one.
afterEach(() => {
  getService(CurrentValueService).environments.clear()
  getService(SecretEnvironmentService).secretEnvironments.clear()
})

const SECRET_ID = "env-dev"
const OTHER_ID = "env-other"

const seedEnvironment = () => {
  environmentsStore.dispatch({
    dispatcher: "replaceEnvironments",
    payload: {
      environments: [
        {
          v: 2,
          id: SECRET_ID,
          name: "Dev",
          variables: [
            {
              key: "host",
              initialValue: "http://127.0.0.1:9099",
              currentValue: "http://127.0.0.1:9099",
              secret: false,
            },
            {
              key: "tenant",
              initialValue: "acme-dev",
              currentValue: "acme-current",
              secret: false,
            },
            {
              key: "token",
              initialValue: "s3cr3t-init",
              currentValue: "s3cr3t-dev",
              secret: true,
            },
          ],
        },
        {
          v: 2,
          id: OTHER_ID,
          name: "Other",
          variables: [],
        },
      ],
    },
  })

  getService(SecretEnvironmentService).addSecretEnvironment(SECRET_ID, [
    {
      key: "token",
      value: "s3cr3t-dev",
      initialValue: "s3cr3t-init",
      varIndex: 2,
    },
  ])
  getService(CurrentValueService).addEnvironment(SECRET_ID, [
    {
      key: "host",
      currentValue: "http://127.0.0.1:9099",
      varIndex: 0,
      isSecret: false,
    },
    {
      key: "tenant",
      currentValue: "acme-current",
      varIndex: 1,
      isSecret: false,
    },
  ])
}

const duplicated = () => environmentsStore.value.environments[2]

beforeEach(seedEnvironment)

describe("duplicateEnvironment — client-local values", () => {
  test("carries the secret values over to the copy", () => {
    duplicateEnvironment(0)

    const copy = duplicated()
    expect(copy.name).toBe("Dev - Duplicate")
    expect(copy.id).not.toBe(SECRET_ID)

    expect(
      getService(SecretEnvironmentService).getSecretEnvironmentVariableValue(
        copy.id,
        2
      )
    ).toEqual({ value: "s3cr3t-dev", initialValue: "s3cr3t-init" })
  })

  test("carries the current values over to the copy", () => {
    duplicateEnvironment(0)

    const copy = duplicated()
    const currentValues = getService(CurrentValueService)

    expect(currentValues.getEnvironmentVariableValue(copy.id, 1)).toBe(
      "acme-current"
    )
    expect(currentValues.getEnvironmentVariableValue(copy.id, 0)).toBe(
      "http://127.0.0.1:9099"
    )
  })

  test("leaves the original environment's values untouched", () => {
    duplicateEnvironment(0)

    const copy = duplicated()
    const secretService = getService(SecretEnvironmentService)

    expect(
      secretService.getSecretEnvironmentVariableValue(SECRET_ID, 2)
    ).toEqual({ value: "s3cr3t-dev", initialValue: "s3cr3t-init" })
    expect(copy.id).not.toBe(SECRET_ID)
  })

  test("clones the entries so the copies do not share objects", () => {
    duplicateEnvironment(0)

    const copy = duplicated()
    const secretService = getService(SecretEnvironmentService)
    const source = secretService.getSecretEnvironmentVariable(SECRET_ID, 2)
    const cloned = secretService.getSecretEnvironmentVariable(copy.id, 2)

    expect(cloned).toEqual(source)
    expect(cloned).not.toBe(source)
  })

  test("resolves the same values through the aggregate selector", () => {
    duplicateEnvironment(0)
    setSelectedEnvironmentIndex({ type: "MY_ENV", index: 2 })

    const resolved = Object.fromEntries(
      getAggregateEnvsWithCurrentValue().map((v) => [v.key, v.currentValue])
    )

    expect(resolved.token).toBe("s3cr3t-dev")
    expect(resolved.tenant).toBe("acme-current")
  })

  test("does not seed values for an index that has no environment", () => {
    const before = getService(SecretEnvironmentService).secretEnvironments.size

    duplicateEnvironment(5)

    expect(environmentsStore.value.environments).toHaveLength(2)
    expect(getService(SecretEnvironmentService).secretEnvironments.size).toBe(
      before
    )
  })
})
