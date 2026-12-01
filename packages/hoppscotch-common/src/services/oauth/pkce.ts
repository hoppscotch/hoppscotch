import { generateRandomString } from "./random"

// RFC 7636 section 7.1 requires the code verifier to come from a CSPRNG: its
// entropy is what protects the authorization code. The shared generator draws
// from `crypto.getRandomValues` and returns 64 characters, inside the 43 to 128
// range from section 4.1.
export const generateCodeVerifier = () => generateRandomString()
