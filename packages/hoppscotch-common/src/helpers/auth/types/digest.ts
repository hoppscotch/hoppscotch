import {
  parseTemplateString,
  HoppRESTAuth,
  HoppRESTRequest,
  Environment,
  HoppRESTHeader,
} from "@hoppscotch/data"
import {
  DigestAuthParams,
  fetchInitialDigestAuthInfo,
  generateDigestAuthHeader,
} from "../digest"
import { buildURLWithQueryParams } from "~/helpers/functional/process-request"
import { getFinalBodyFromRequest } from "~/helpers/utils/EffectiveURL"

export async function generateDigestAuthHeaders(
  auth: HoppRESTAuth,
  request: HoppRESTRequest,
  envVars: Environment["variables"],
  showKeyIfSecret = false
): Promise<HoppRESTHeader[]> {
  if (auth.authType !== "digest") return []

  const { method, endpoint, params } = request

  // Sign the URL that is actually sent, including active query parameters
  // from the Parameters tab (encoded the same way as on the wire)
  const urlWithParams = buildURLWithQueryParams(
    parseTemplateString(endpoint, envVars),
    (params ?? [])
      .filter((param) => param.active && param.key !== "")
      .map((param): [string, string] => [
        parseTemplateString(param.key, envVars),
        parseTemplateString(param.value, envVars),
      ])
  )

  // Step 1: Fetch the initial auth info (nonce, realm, etc.)
  const authInfo = await fetchInitialDigestAuthInfo(urlWithParams, method)

  // Get the body content for digest calculation
  const reqBody = getFinalBodyFromRequest(request, envVars, showKeyIfSecret)

  // Step 2: Set up the parameters for the digest authentication header
  const digestAuthParams: DigestAuthParams = {
    username: parseTemplateString(auth.username, envVars),
    password: parseTemplateString(auth.password, envVars),
    realm: auth.realm
      ? parseTemplateString(auth.realm, envVars)
      : authInfo.realm,
    nonce: auth.nonce
      ? parseTemplateString(auth.nonce, envVars)
      : authInfo.nonce,
    endpoint: urlWithParams,
    method,
    algorithm: auth.algorithm ?? authInfo.algorithm,
    qop: auth.qop ? parseTemplateString(auth.qop, envVars) : authInfo.qop,
    opaque: auth.opaque
      ? parseTemplateString(auth.opaque, envVars)
      : authInfo.opaque,
    reqBody: typeof reqBody === "string" ? reqBody : "",
  }

  // Step 3: Generate the Authorization header
  const authHeaderValue = await generateDigestAuthHeader(digestAuthParams)

  return [
    {
      active: true,
      key: "Authorization",
      value: authHeaderValue,
      description: "",
    },
  ]
}
