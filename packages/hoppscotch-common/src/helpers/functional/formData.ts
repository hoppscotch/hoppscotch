import type { FormDataKeyValue } from "@hoppscotch/data"

type FormDataEntry = {
  key: string
  contentType?: string
  value: string | Blob
}

/**
 * Strips empty or undefined optional `contentType` keys so strict persistence
 * layers (such as Firestore) never receive explicit `undefined` fields.
 */
export const normalizeFormDataEntry = (
  entry: FormDataKeyValue
): FormDataKeyValue => {
  if (!entry.contentType) {
    const copy = { ...entry }
    delete copy.contentType
    return copy
  }

  return entry
}

export const toFormData = (values: FormDataEntry[]) => {
  const formData = new FormData()

  values.forEach(({ key, value, contentType }) => {
    if (contentType) {
      formData.append(
        key,
        new Blob([value], {
          type: contentType,
        }),
        key
      )

      return
    }

    formData.append(key, value)
  })

  return formData
}
