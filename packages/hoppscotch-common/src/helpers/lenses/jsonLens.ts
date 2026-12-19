import { defineAsyncComponent } from "vue"
import { Lens } from "./lenses"
import { isJSONContentType } from "../utils/contenttypes"
import { decodeResponseBody } from "../utils/responseBody"

/**
 * Checks if response body contents can be parsed as valid JSON
 */
export function isValidJSONResponse(
  contents: string | ArrayBuffer,
  contentType?: string | null
): boolean {
  if (!contents) {
    return false
  }

  const resolvedStr =
    contents instanceof ArrayBuffer
      ? decodeResponseBody(contents, contentType)
      : contents

  if (!resolvedStr.trim()) {
    return false
  }

  try {
    JSON.parse(resolvedStr)
    return true
  } catch (_e) {
    return false
  }
}

const jsonLens: Lens = {
  lensName: "response.json",
  isSupportedContentType: isJSONContentType,
  renderer: "json",
  rendererImport: defineAsyncComponent(
    () => import("~/components/lenses/renderers/JSONLensRenderer.vue")
  ),
}

export default jsonLens
