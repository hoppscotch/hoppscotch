import * as O from "fp-ts/Option"
import { pipe } from "fp-ts/function"
import { RelayResponse } from "@hoppscotch/kernel"
import { RunQueryOptions } from "~/helpers/graphql/connection"
import { OperationType } from "@urql/core"
import { parseBytesToJSON } from "~/helpers/functional/json"

export type HoppGQLSuccessResponse = {
  type: "response"
  time: number
  operationName: string | undefined
  operationType: OperationType
  data: string
  rawQuery?: RunQueryOptions
}

export type GQLTransformError = {
  type: "error"
  error: {
    type: "transform_error"
    message: string
  }
}

type GQLParsedResponse = {
  data?: unknown
  errors?: Array<{ message: string }>
}

const createTransformError = (message: string): GQLTransformError => ({
  type: "error",
  error: {
    type: "transform_error" as const,
    message,
  },
})

const validateResponse = (data: unknown): GQLParsedResponse | null => {
  if (typeof data !== "object" || data === null) return null

  const hasValidData = "data" in data && data.data !== undefined
  const hasValidErrors =
    "errors" in data &&
    Array.isArray(data.errors) &&
    data.errors.every(
      (e) => typeof e === "object" && e !== null && "message" in e
    )

  return hasValidData || hasValidErrors ? (data as GQLParsedResponse) : null
}

export const GQLResponse = {
  async toResponse(
    response: RelayResponse,
    options: RunQueryOptions
  ): Promise<HoppGQLSuccessResponse | GQLTransformError> {
    // Parse the bytes whatever the media type says: a GraphQL response is JSON,
    // but servers also label it `application/graphql-response+json` (the
    // GraphQL over HTTP media type), which the relay does not report as JSON.
    const parsedJSON = pipe(
      parseBytesToJSON<unknown>(response.body.body),
      O.fold(
        () => createTransformError("Invalid JSON response"),
        (json) => {
          const validBody = validateResponse(json)
          return validBody
            ? {
                type: "response" as const,
                time: response.meta?.timing
                  ? response.meta.timing.end - response.meta.timing.start
                  : 0,
                operationName: options.operationName,
                // The run's actual operation — `options.query` is the whole
                // editor document, whose first keyword can belong to a
                // different operation in a multi-operation document
                operationType: options.operationType,
                data: JSON.stringify(validBody, null, 2),
                rawQuery: options,
              }
            : createTransformError("Invalid GraphQL response structure")
        }
      )
    )

    return parsedJSON
  },
}
