import * as E from "fp-ts/Either"
import { describe, expect, it } from "vitest"

import { hoppPostmanImporter } from "../import-export/import/postman"

const postmanCollectionWithArrayHeader = JSON.stringify({
  info: {
    name: "Array Header Import",
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [
    {
      name: "Import Array Header",
      request: {
        method: "GET",
        header: [
          {
            key: "Authorization",
            value: ["Basic xxxxx", "Basic xxxxxxxxxxxx="],
          },
          {
            key: "Content-Type",
            value: "application/x-www-form-urlencoded",
          },
        ],
        url: "https://echo.hoppscotch.io/get",
      },
    },
  ],
})

describe("Postman importer", () => {
  it("coerces array header values instead of crashing during import", async () => {
    const result = await hoppPostmanImporter([
      postmanCollectionWithArrayHeader,
    ])()

    expect(E.isRight(result)).toBe(true)

    if (E.isLeft(result)) {
      throw new Error("Expected Postman import to succeed")
    }

    expect(result.right[0].requests[0].headers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "Authorization",
          value: "Basic xxxxx,Basic xxxxxxxxxxxx=",
          active: true,
        }),
        expect.objectContaining({
          key: "Content-Type",
          value: "application/x-www-form-urlencoded",
          active: true,
        }),
      ])
    )
  })

  describe("OAuth 2.0 grant types", () => {
    const importOAuthRequest = async (
      oauth2: Array<{ key: string; value: string | boolean }>
    ) => {
      const collection = JSON.stringify({
        info: {
          name: "OAuth Import",
          schema:
            "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        item: [
          {
            name: "OAuth request",
            request: {
              method: "GET",
              url: "https://echo.hoppscotch.io/get",
              auth: {
                type: "oauth2",
                oauth2: oauth2.map((entry) => ({ ...entry, type: "string" })),
              },
            },
          },
        ],
      })

      const result = await hoppPostmanImporter([collection])()

      if (E.isLeft(result)) {
        throw new Error("Expected Postman import to succeed")
      }

      return result.right[0].requests[0].auth
    }

    it("imports Client Credentials with the token URL and client authentication", async () => {
      const auth = await importOAuthRequest([
        { key: "grant_type", value: "client_credentials" },
        { key: "accessTokenUrl", value: "https://auth.example.com/token" },
        { key: "clientId", value: "demo-client" },
        { key: "clientSecret", value: "demo-secret" },
        { key: "scope", value: "read write" },
        { key: "client_authentication", value: "body" },
      ])

      expect(auth).toMatchObject({
        authType: "oauth-2",
        grantTypeInfo: {
          grantType: "CLIENT_CREDENTIALS",
          authEndpoint: "https://auth.example.com/token",
          clientID: "demo-client",
          clientSecret: "demo-secret",
          scopes: "read write",
          clientAuthentication: "IN_BODY",
        },
      })
    })

    it("defaults Client Credentials to the Basic Auth header like Postman", async () => {
      const auth = await importOAuthRequest([
        { key: "grant_type", value: "client_credentials" },
        { key: "accessTokenUrl", value: "https://auth.example.com/token" },
      ])

      expect(auth).toMatchObject({
        grantTypeInfo: {
          grantType: "CLIENT_CREDENTIALS",
          clientAuthentication: "AS_BASIC_AUTH_HEADERS",
        },
      })
    })

    it("imports Password Credentials with the username and password", async () => {
      const auth = await importOAuthRequest([
        { key: "grant_type", value: "password_credentials" },
        { key: "accessTokenUrl", value: "https://auth.example.com/token" },
        { key: "clientId", value: "demo-client" },
        { key: "username", value: "alice" },
        { key: "password", value: "{{password}}" },
      ])

      expect(auth).toMatchObject({
        grantTypeInfo: {
          grantType: "PASSWORD",
          authEndpoint: "https://auth.example.com/token",
          clientID: "demo-client",
          username: "alice",
          password: "<<password>>",
        },
      })
    })

    it("imports Implicit with the authorization URL", async () => {
      const auth = await importOAuthRequest([
        { key: "grant_type", value: "implicit" },
        { key: "authUrl", value: "https://auth.example.com/authorize" },
        { key: "clientId", value: "demo-client" },
      ])

      expect(auth).toMatchObject({
        grantTypeInfo: {
          grantType: "IMPLICIT",
          authEndpoint: "https://auth.example.com/authorize",
          clientID: "demo-client",
        },
      })
    })

    it("turns PKCE on for authorization_code_with_pkce", async () => {
      const auth = await importOAuthRequest([
        { key: "grant_type", value: "authorization_code_with_pkce" },
        { key: "challengeAlgorithm", value: "S256" },
        { key: "authUrl", value: "https://auth.example.com/authorize" },
        { key: "accessTokenUrl", value: "https://auth.example.com/token" },
      ])

      expect(auth).toMatchObject({
        grantTypeInfo: {
          grantType: "AUTHORIZATION_CODE",
          authEndpoint: "https://auth.example.com/authorize",
          tokenEndpoint: "https://auth.example.com/token",
          isPKCE: true,
          codeVerifierMethod: "S256",
        },
      })
    })

    it("keeps Authorization Code without PKCE when no grant type is set", async () => {
      const auth = await importOAuthRequest([
        { key: "authUrl", value: "https://auth.example.com/authorize" },
        { key: "accessTokenUrl", value: "https://auth.example.com/token" },
      ])

      expect(auth).toMatchObject({
        grantTypeInfo: {
          grantType: "AUTHORIZATION_CODE",
          isPKCE: false,
        },
      })
    })
  })
})
