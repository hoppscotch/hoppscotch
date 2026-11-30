<template>
  <input
    v-model="currentValue"
    type="text"
    class="min-w-[4rem] w-full truncate rounded bg-transparent text-secondaryLight focus:outline-none focus:ring-1 focus:ring-dividerDark"
    :placeholder="t('environment.edit_current_value')"
    :aria-label="
      variableKey
        ? `${t('environment.edit_current_value')}: ${variableKey}`
        : t('environment.edit_current_value')
    "
    :name="name"
  />
</template>

<script setup lang="ts">
import { useService } from "dioc/vue"
import { computed } from "vue"
import { useI18n } from "~/composables/i18n"
import { CurrentValueService } from "~/services/current-environment-value.service"

const props = defineProps<{
  envId: string
  varIndex: number
  variableKey: string
  /**
   * Value shown when this device has no entry for the variable yet, matching
   * how requests resolve it (service value first, then the definition).
   */
  fallbackValue?: string
  name?: string
}>()

const t = useI18n()
const currentEnvironmentValueService = useService(CurrentValueService)

/**
 * Read/write `CurrentValueService` directly so the cell never keeps local
 * shadow state and always reflects the value the next request will resolve.
 * The variable's key is only consulted when the environment has no entry on
 * this device yet. Keyless variables are skipped: the service's cleanup
 * watcher drops keyless entries on the next tick, erasing the write.
 */
const currentValue = computed({
  get: () =>
    currentEnvironmentValueService.getEnvironmentVariableValue(
      props.envId,
      props.varIndex
    ) ??
    props.fallbackValue ??
    "",
  set: (value: string) => {
    if (!props.envId || !props.variableKey) return

    currentEnvironmentValueService.setEnvironmentVariableValue(
      props.envId,
      props.varIndex,
      value,
      props.variableKey
    )
  },
})
</script>
