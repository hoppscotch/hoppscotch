<template>
  <NodeViewWrapper as="div" contenteditable="false">
    {{ description }}
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { useI18n } from "@composables/i18n"
import { NodeViewWrapper, nodeViewProps } from "@tiptap/vue-3"
import { computed } from "vue"

const props = defineProps(nodeViewProps)
const t = useI18n()
const description = computed(() => {
  const alt = props.node.attrs.alt
  return typeof alt === "string" && alt.trim()
    ? alt
    : t("documentation.image.unavailable")
})
</script>
