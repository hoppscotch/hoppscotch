// 64 characters drawn from a CSPRNG. Used for the OAuth `state` value and for
// the PKCE code verifier, which RFC 7636 allows to be 43 to 128 characters.
export const generateRandomString = () => {
  const length = 64
  const possible =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
  const values = crypto.getRandomValues(new Uint8Array(length))
  return values.reduce((acc, x) => acc + possible[x % possible.length], "")
}
