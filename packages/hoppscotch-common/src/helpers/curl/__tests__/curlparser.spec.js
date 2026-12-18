// @ts-check
// ^^^ Enables Type Checking by the TypeScript compiler

import { describe, expect, test } from "vitest"
import { makeRESTRequest, rawKeyValueEntriesToString } from "@hoppscotch/data"
import { parseCurlToHoppRESTReq } from ".."
import { extractWindowsCurlArguments } from "../sub_helpers/windows"

describe("Chrome Copy as cURL (cmd)", () => {
  test.each(["\n", "\r\n"])(
    "imports headers and query parameters with %j line endings",
    (newline) => {
      // Arrange
      const command = [
        'curl ^"https://example.com/info?page=1^&search=hello^%^20world^"',
        '  -H ^"accept: application/json, text/plain, */*^"',
        '  -H ^"authorization: test-token^"',
        '  -H ^"cache-control: no-cache^"',
        '  -b ^"session=test; theme=dark^"',
      ].join(` ^${newline}`)

      // Act
      const request = parseCurlToHoppRESTReq(command)

      // Assert
      expect(request.endpoint).toBe("https://example.com/info")
      expect(request.headers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "accept",
            value: "application/json, text/plain, */*",
          }),
          expect.objectContaining({
            key: "authorization",
            value: "test-token",
          }),
          expect.objectContaining({ key: "cache-control", value: "no-cache" }),
          expect.objectContaining({
            key: "Cookie",
            value: "session=test; theme=dark",
          }),
        ])
      )
      expect(request.params).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: "page", value: "1" }),
          expect.objectContaining({ key: "search", value: "hello world" }),
        ])
      )
    }
  )

  test.each([String.raw`^\^"`, '^"^"'])(
    "preserves literal quotes encoded as %s",
    (quote) => {
      // Arrange
      const command = `curl --url ^"https://example.com/api^" -H ^"sec-ch-ua-platform: ${quote}Windows${quote}^" -H ^"content-type: application/json^" --data-raw ^"{${quote}name${quote}:${quote}O'Brien${quote},${quote}path${quote}:${quote}C:^\\^\\^\\^\\temp${quote}}^"`

      // Act
      const request = parseCurlToHoppRESTReq(command)

      // Assert
      expect(request.method).toBe("POST")
      expect(request.headers).toContainEqual(
        expect.objectContaining({
          key: "sec-ch-ua-platform",
          value: '"Windows"',
        })
      )
      expect(JSON.parse(request.body.body)).toEqual({
        name: "O'Brien",
        path: "C:\\temp",
      })
    }
  )

  test("recognizes a quoted CMD header after unquoted flags", () => {
    const request = parseCurlToHoppRESTReq(
      'curl ^"https://example.com/api^" --compressed -H ^"Accept: application/json^"'
    )

    expect(request.endpoint).toBe("https://example.com/api")
    expect(request.headers).toContainEqual(
      expect.objectContaining({ key: "Accept", value: "application/json" })
    )
  })

  test.each([" ", " ^\n", " ^\r\n"])(
    "recognizes CMD after an unquoted option value and separator %j",
    (separator) => {
      const request = parseCurlToHoppRESTReq(
        `curl ^"https://example.com/api^" -X POST${separator}-H ^"Accept: application/json^"`
      )

      expect(request.method).toBe("POST")
      expect(request.endpoint).toBe("https://example.com/api")
      expect(request.headers).toContainEqual(
        expect.objectContaining({ key: "Accept", value: "application/json" })
      )
    }
  )

  test("restores quoted CMD arguments with adjacent unquoted text", () => {
    const command =
      'curl ^"https://example.com/api^"/v2 -H ^"X-Trace: prefix ^"suffix'
    const request = parseCurlToHoppRESTReq(command)

    expect(request.endpoint).toBe("https://example.com/api/v2")
    expect(request.headers).toContainEqual(
      expect.objectContaining({ key: "X-Trace", value: "prefix suffix" })
    )
  })

  test.each([
    'curl ^"https://example.com^"',
    `curl --url ^"https://example.com^" -H 'X-Literal: ^"keep^^this^"'`,
  ])(
    "leaves Bash commands with an ambiguous caret-quoted URL untouched (%s)",
    (command) => {
      const result = extractWindowsCurlArguments(command)

      expect(result.command).toBe(command)
    }
  )

  test.each(["", " -X POST"])(
    "does not interpret CMD-like text inside a Bash header as shell syntax (%s)",
    (options) => {
      const value = '^"keep --compressed -H ^"'
      const command = `curl ^"https://example.com^"${options} -H 'X-Literal: ${value}'`

      expect(extractWindowsCurlArguments(command).command).toBe(command)
      expect(parseCurlToHoppRESTReq(command).headers).toContainEqual(
        expect.objectContaining({ key: "X-Literal", value })
      )
    }
  )

  test("recognizes a single quoted URL when the command uses curl.exe", () => {
    const { endpoint } = parseCurlToHoppRESTReq(
      'curl.exe ^"https://example.com/api^"'
    )
    expect(endpoint).toBe("https://example.com/api")
  })

  test("preserves Bash caret and quote literals", () => {
    // Arrange
    const command = `curl 'https://example.com/' -H 'X-Literal: ^"keep^^this^"'`

    // Act
    const request = parseCurlToHoppRESTReq(command)

    // Assert
    expect(request.headers).toContainEqual(
      expect.objectContaining({
        key: "X-Literal",
        value: '^"keep^^this^"',
      })
    )
  })

  test("preserves CMD literal special characters and multiline body", () => {
    // Arrange
    const command = String.raw`curl ^"https://example.com/api^" -H ^"content-type: text/plain^" -H ^"X-Literal: ^^ ^& ^| ^< ^> ^( ^) ^% ^$'keep'^" --data-raw ^"first^

second^"`

    // Act
    const request = parseCurlToHoppRESTReq(command)

    // Assert
    expect(request.headers).toContainEqual(
      expect.objectContaining({
        key: "X-Literal",
        value: "^ & | < > ( ) % $'keep'",
      })
    )
    expect(request.body.body).toBe("first\nsecond")
  })

  test("rejects an unterminated CMD argument", () => {
    // Arrange
    const command =
      'curl ^"https://example.com/^" -H ^"authorization: test-token'

    // Act / Assert
    expect(() => parseCurlToHoppRESTReq(command)).toThrow()
  })
})

const samples = [
  {
    command: `
      curl --request GET \
      --url https://echo.hoppscotch.io/ \
      --header 'content-type: application/x-www-form-urlencoded' \
      --data a=b \
      --data c=d
    `,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: "application/x-www-form-urlencoded",
        body: rawKeyValueEntriesToString([
          {
            active: true,
            key: "a",
            value: "b",
          },
          {
            active: true,
            key: "c",
            value: "d",
          },
        ]),
      },
      headers: [],
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `
      curl 'http://avs:def@127.0.0.1:8000/api/admin/crm/brand/4'
        -X PUT
        -H 'User-Agent: Mozilla/5.0 (X11; Linux x86_64; rv:78.0) Gecko/20100101 Firefox/78.0'
        -H 'Accept: application/json, text/plain, */*'
        -H 'Accept-Language: en'
        --compressed
        -H 'Content-Type: application/hal+json;charset=utf-8'
        -H 'Origin: http://localhost:3012'
        -H 'Connection: keep-alive'
        -H 'Referer: http://localhost:3012/crm/company/4'
        --data-raw '{"id":4,"crm_company_id":4,"industry_primary_id":2,"industry_head_id":2,"industry_body_id":2,"code":"01","barcode":"222010101","summary":"Healt-Seasoning-Basic-Hori-Kello","name":"Kellolaa","sub_code":"01","sub_name":"Hori","created_at":"2020-06-08 08:50:02","updated_at":"2020-06-08 08:50:02","company":4,"primary":{"id":2,"code":"2","name":"Healt","created_at":"2020-05-19 07:05:02","updated_at":"2020-05-19 07:09:28"},"head":{"id":2,"code":"2","name":"Seasoning","created_at":"2020-04-14 19:34:33","updated_at":"2020-04-14 19:34:33"},"body":{"id":2,"code":"2","name":"Basic","created_at":"2020-04-14 19:33:54","updated_at":"2020-04-14 19:33:54"},"contacts":[]}'
    `,
    response: makeRESTRequest({
      method: "PUT",
      name: "Untitled",
      endpoint: "http://127.0.0.1:8000/api/admin/crm/brand/4",
      auth: {
        authType: "basic",
        authActive: true,
        username: "avs",
        password: "def",
      },
      body: {
        contentType: "application/hal+json",
        body: `{
  "id": 4,
  "crm_company_id": 4,
  "industry_primary_id": 2,
  "industry_head_id": 2,
  "industry_body_id": 2,
  "code": "01",
  "barcode": "222010101",
  "summary": "Healt-Seasoning-Basic-Hori-Kello",
  "name": "Kellolaa",
  "sub_code": "01",
  "sub_name": "Hori",
  "created_at": "2020-06-08 08:50:02",
  "updated_at": "2020-06-08 08:50:02",
  "company": 4,
  "primary": {
    "id": 2,
    "code": "2",
    "name": "Healt",
    "created_at": "2020-05-19 07:05:02",
    "updated_at": "2020-05-19 07:09:28"
  },
  "head": {
    "id": 2,
    "code": "2",
    "name": "Seasoning",
    "created_at": "2020-04-14 19:34:33",
    "updated_at": "2020-04-14 19:34:33"
  },
  "body": {
    "id": 2,
    "code": "2",
    "name": "Basic",
    "created_at": "2020-04-14 19:33:54",
    "updated_at": "2020-04-14 19:33:54"
  },
  "contacts": []
}`,
      },
      headers: [
        {
          active: true,
          key: "User-Agent",
          value:
            "Mozilla/5.0 (X11; Linux x86_64; rv:78.0) Gecko/20100101 Firefox/78.0",
          description: "",
        },
        {
          active: true,
          key: "Accept",
          value: "application/json, text/plain, */*",
          description: "",
        },
        {
          active: true,
          key: "Accept-Language",
          value: "en",
          description: "",
        },
        {
          active: true,
          key: "Origin",
          value: "http://localhost:3012",
          description: "",
        },
        {
          active: true,
          key: "Connection",
          value: "keep-alive",
          description: "",
        },
        {
          active: true,
          key: "Referer",
          value: "http://localhost:3012/crm/company/4",
          description: "",
        },
      ],
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl google.com`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://google.com/",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: null,
        body: null,
      },
      headers: [],
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl -X POST -d '{"foo":"bar"}' http://localhost:1111/hello/world/?bar=baz&buzz`,
    response: makeRESTRequest({
      method: "POST",
      name: "Untitled",
      endpoint: "http://localhost:1111/hello/world/?buzz",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: "application/json",
        body: `{\n  "foo": "bar"\n}`,
      },
      headers: [],
      params: [
        {
          active: true,
          key: "bar",
          value: "baz",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --get -d "tool=curl" -d "age=old" https://example.com`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://example.com/",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: null,
        body: null,
      },
      headers: [],
      params: [
        {
          active: true,
          key: "tool",
          value: "curl",
          description: "",
        },
        {
          active: true,
          key: "age",
          value: "old",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl -F hello=hello2 -F hello3=@hello4.txt bing.com`,
    response: makeRESTRequest({
      method: "POST",
      name: "Untitled",
      endpoint: "https://bing.com/",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: "multipart/form-data",
        body: [
          {
            active: true,
            isFile: false,
            key: "hello",
            value: "hello2",
          },
          {
            active: true,
            isFile: false,
            key: "hello3",
            value: "",
          },
        ],
      },
      headers: [],
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command:
      "curl -X GET localhost -H 'Accept: application/json' --user root:toor",
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "http://localhost/",
      auth: {
        authType: "basic",
        authActive: true,
        username: "root",
        password: "toor",
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "Accept",
          value: "application/json",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command:
      "curl -X GET localhost --header 'Authorization: Basic dXNlcjpwYXNz'",
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "http://localhost/",
      auth: {
        authType: "basic",
        authActive: true,
        username: "user",
        password: "pass",
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "Authorization",
          value: "Basic dXNlcjpwYXNz",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command:
      "curl -X GET localhost:9900 --header 'Authorization: Basic 77898dXNlcjpwYXNz'",
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "http://localhost:9900/",
      auth: {
        authType: "inherit",
        authActive: true,
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "Authorization",
          value: "Basic 77898dXNlcjpwYXNz",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command:
      "curl -X GET localhost --header 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'",
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "http://localhost/",
      auth: {
        authType: "bearer",
        authActive: true,
        token:
          "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "Authorization",
          value:
            "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --get -I -d "tool=curl" -d "platform=hoppscotch" -d"io" https://hoppscotch.io`,
    response: makeRESTRequest({
      method: "HEAD",
      name: "Untitled",
      endpoint: "https://hoppscotch.io/?io",
      auth: {
        authActive: true,
        authType: "inherit",
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [
        {
          active: true,
          key: "tool",
          value: "curl",
          description: "",
        },
        {
          active: true,
          key: "platform",
          value: "hoppscotch",
          description: "",
        },
      ],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl 'https://someshadywebsite.com/questionable/path/?and=params&so&stay=tuned&' \
  -H 'user-agent: Mozilla/5.0' \
  -H 'accept: text/html' \
  -H $'cookie: cookie-cookie' \
  --data $'------WebKitFormBoundaryj3oufpIISPa2DP7c\\r\\nContent-Disposition: form-data; name="EmailAddress"\\r\\n\\r\\ntest@test.com\\r\\n------WebKitFormBoundaryj3oufpIISPa2DP7c\\r\\nContent-Disposition: form-data; name="Entity"\\r\\n\\r\\n1\\r\\n------WebKitFormBoundaryj3oufpIISPa2DP7c--\\r\\n'`,
    response: makeRESTRequest({
      method: "POST",
      name: "Untitled",
      endpoint: "https://someshadywebsite.com/questionable/path/?so",
      auth: {
        authActive: true,
        authType: "inherit",
      },
      body: {
        contentType: "multipart/form-data",
        body: [
          {
            active: true,
            isFile: false,
            key: "EmailAddress",
            value: "test@test.com",
          },
          {
            active: true,
            isFile: false,
            key: "Entity",
            value: "1",
          },
        ],
      },
      params: [
        {
          active: true,
          key: "and",
          value: "params",
          description: "",
        },
        {
          active: true,
          key: "stay",
          value: "tuned",
          description: "",
        },
      ],
      headers: [
        {
          active: true,
          key: "user-agent",
          value: "Mozilla/5.0",
          description: "",
        },
        {
          active: true,
          key: "accept",
          value: "text/html",
          description: "",
        },
        {
          active: true,
          key: "cookie",
          value: "cookie-cookie",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command:
      "curl localhost -H 'content-type: multipart/form-data; boundary=------------------------d74496d66958873e' --data '-----------------------------d74496d66958873e\\r\\nContent-Disposition: form-data; name=\"file\"; filename=\"test.txt\"\\r\\nContent-Type: text/plain\\r\\n\\r\\nHello World\\r\\n\\r\\n-----------------------------d74496d66958873e--\\r\\n'",
    response: makeRESTRequest({
      method: "POST",
      name: "Untitled",
      endpoint: "http://localhost/",
      auth: {
        authActive: true,
        authType: "inherit",
      },
      body: {
        contentType: "multipart/form-data",
        body: [
          {
            active: true,
            isFile: false,
            key: "file",
            value: "",
          },
        ],
      },
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl 'https://hoppscotch.io/' \
    -H 'authority: hoppscotch.io' \
    -H 'sec-ch-ua: " Not A;Brand";v="99", "Chromium";v="98", "Google Chrome";v="98"' \
    -H 'accept: */*' \
    -H 'user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/98.0.4758.102 Safari/537.36' \
    -H 'sec-ch-ua-platform: "Windows"' \
    -H 'accept-language: en-US,en;q=0.9,ml;q=0.8' \
    --compressed`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://hoppscotch.io/",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "authority",
          value: "hoppscotch.io",
          description: "",
        },
        {
          active: true,
          key: "sec-ch-ua",
          value:
            '" Not A;Brand";v="99", "Chromium";v="98", "Google Chrome";v="98"',
          description: "",
        },
        {
          active: true,
          key: "accept",
          value: "*/*",
          description: "",
        },
        {
          active: true,
          key: "user-agent",
          value:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/98.0.4758.102 Safari/537.36",
          description: "",
        },
        {
          active: true,
          key: "sec-ch-ua-platform",
          value: '"Windows"',
          description: "",
        },
        {
          active: true,
          key: "accept-language",
          value: "en-US,en;q=0.9,ml;q=0.8",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --request GET \
    --url 'https://echo.hoppscotch.io/?hello=there' \
    --header 'content-type: application/x-www-form-urlencoded' \
    --header 'something: other-thing' \
    --data a=b \
    --data c=d`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      auth: { authType: "inherit", authActive: true },
      body: {
        contentType: "application/x-www-form-urlencoded",
        body: rawKeyValueEntriesToString([
          {
            key: "a",
            value: "b",
            active: true,
          },
          {
            key: "c",
            value: "d",
            active: true,
          },
        ]),
      },
      params: [
        {
          active: true,
          key: "hello",
          value: "there",
          description: "",
        },
      ],
      headers: [
        {
          active: true,
          key: "something",
          value: "other-thing",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --request POST \
    --url 'https://echo.hoppscotch.io/?hello=there' \
    --header 'content-type: multipart/form-data' \
    --header 'something: other-thing' \
    --form a=b \
    --form c=d`,
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      method: "POST",
      auth: { authType: "inherit", authActive: true },
      headers: [
        {
          active: true,
          key: "something",
          value: "other-thing",
          description: "",
        },
      ],
      body: {
        contentType: "multipart/form-data",
        body: [
          {
            active: true,
            isFile: false,
            key: "a",
            value: "b",
          },
          {
            active: true,
            isFile: false,
            key: "c",
            value: "d",
          },
        ],
      },
      params: [
        {
          active: true,
          key: "hello",
          value: "there",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: "curl 'muxueqz.top/skybook.html'",
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "https://muxueqz.top/skybook.html",
      method: "GET",
      auth: { authType: "inherit", authActive: true },
      headers: [],
      body: { contentType: null, body: null },
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: "curl -F abcd=efghi",
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      method: "POST",
      auth: { authType: "inherit", authActive: true },
      headers: [],
      body: {
        contentType: "multipart/form-data",
        body: [
          {
            active: true,
            isFile: false,
            key: "abcd",
            value: "efghi",
          },
        ],
      },
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: "curl 127.0.0.1 -X custommethod",
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "http://127.0.0.1/",
      method: "CUSTOMMETHOD",
      auth: { authType: "inherit", authActive: true },
      headers: [],
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: "curl echo.hoppscotch.io -A pinephone",
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      method: "GET",
      auth: { authType: "inherit", authActive: true },
      headers: [
        {
          active: true,
          key: "User-Agent",
          value: "pinephone",
          description: "",
        },
      ],
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: "curl echo.hoppscotch.io -G",
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      method: "GET",
      auth: { authType: "inherit", authActive: true },
      headers: [],
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --get -I -d "tool=hopp" https://example.org`,
    response: makeRESTRequest({
      name: "Untitled",
      endpoint: "https://example.org/",
      method: "HEAD",
      auth: { authType: "inherit", authActive: true },
      headers: [],
      body: {
        contentType: null,
        body: null,
      },
      params: [
        {
          active: true,
          key: "tool",
          value: "hopp",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl google.com -u userx`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://google.com/",
      auth: {
        authType: "basic",
        authActive: true,
        username: "userx",
        password: "",
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl google.com -H "Authorization"`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://google.com/",
      auth: {
        authType: "inherit",
        authActive: true,
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl \`
  google.com -H "content-type: application/json"`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://google.com/",
      auth: {
        authType: "inherit",
        authActive: true,
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl 192.168.0.24:8080/ping`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "http://192.168.0.24:8080/ping",
      auth: {
        authType: "inherit",
        authActive: true,
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl https://example.com -d "alpha=beta&request_id=4"`,
    response: makeRESTRequest({
      method: "POST",
      name: "Untitled",
      endpoint: "https://example.com/",
      auth: {
        authType: "inherit",
        authActive: true,
      },
      body: {
        contentType: "application/x-www-form-urlencoded",
        body: rawKeyValueEntriesToString([
          {
            active: true,
            key: "alpha",
            value: "beta",
          },
          {
            active: true,
            key: "request_id",
            value: "4",
          },
        ]),
      },
      params: [],
      headers: [],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --location 'https://api.example.net/id/1164/requests' \
    --header 'Accept: application/vnd.test-data.v2.1+json' \
    --header 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode 'data={"type":"test","typeId":"101"}' \
    --data-urlencode 'data2={"type":"test2","typeId":"123"}'`,
    response: makeRESTRequest({
      method: "POST",
      name: "Untitled",
      endpoint: "https://api.example.net/id/1164/requests",
      auth: {
        authType: "inherit",
        authActive: true,
      },
      body: {
        contentType: "application/x-www-form-urlencoded",
        body: `data: {"type":"test","typeId":"101"}
data2: {"type":"test2","typeId":"123"}`,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "Accept",
          value: "application/vnd.test-data.v2.1+json",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
  {
    command: `curl --request GET \
    --url https://echo.hoppscotch.io/ \
    --header 'Authorization:Basic YXNkZmdoOjEyMzQ=' \
    --header 'User-Agent:Mozilla/5.0 (X11; Linux x86_64; rv:78.0) Gecko/20100101 Firefox/78.0'
    --header 'foo:bar'`,
    response: makeRESTRequest({
      method: "GET",
      name: "Untitled",
      endpoint: "https://echo.hoppscotch.io/",
      auth: {
        authType: "basic",
        authActive: true,
        username: "asdfgh",
        password: "1234",
      },
      body: {
        contentType: null,
        body: null,
      },
      params: [],
      headers: [
        {
          active: true,
          key: "Authorization",
          value: "Basic YXNkZmdoOjEyMzQ=",
          description: "",
        },
        {
          active: true,
          key: "User-Agent",
          value:
            "Mozilla/5.0 (X11; Linux x86_64; rv:78.0) Gecko/20100101 Firefox/78.0",
          description: "",
        },
        {
          active: true,
          key: "foo",
          value: "bar",
          description: "",
        },
      ],
      preRequestScript: "",
      testScript: "",
      requestVariables: [],
      responses: {},
      description: null,
    }),
  },
]

describe("Parse curl command to Hopp REST Request", () => {
  test("parses json body with semicolon-only headers", () => {
    const command = String.raw`curl 'https://echo.hoppscotch.io/api/process/insert' \
  -H 'Authorization-OAuth2;' \
  -H 'Authorization-OAuth2-Client;' \
  -H 'Authorization-OAuth2-Refresh;' \
  -H 'Content-Type: application/json;charset=UTF-8' \
  --data-raw '{"insertProcessDto":{"name":"测hi退回"},"formSaveDTO":{"formProps":"{\"list\":[]}"}}' \
  --insecure`

    const actual = parseCurlToHoppRESTReq(command)

    expect(actual.method).toBe("POST")
    expect(actual.endpoint).toBe(
      "https://echo.hoppscotch.io/api/process/insert"
    )
    expect(actual.body.contentType).toBe("application/json")

    const parsedBody = JSON.parse(actual.body.body)
    expect(parsedBody.insertProcessDto.name).toBe("测hi退回")
    expect(JSON.parse(parsedBody.formSaveDTO.formProps)).toEqual({ list: [] })
  })

  test("parses json body containing escaped XML", () => {
    const command = String.raw`curl 'https://echo.hoppscotch.io/api/process/insert' \
  -H 'Authorization-OAuth2;' \
  -H 'Authorization-OAuth2-Client;' \
  -H 'Authorization-OAuth2-Refresh;' \
  -H 'Content-Type: application/json;charset=UTF-8' \
  --data-raw '{"insertProcessDto":{"bpmnXmlString":"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<bpmn2:definitions xmlns:bpmn2=\"http://www.omg.org/spec/BPMN/20100524/MODEL\"></bpmn2:definitions>"},"formSaveDTO":{"formProps":"{\"list\":[]}"}}' \
  --insecure`

    const actual = parseCurlToHoppRESTReq(command)

    expect(actual.method).toBe("POST")
    expect(actual.endpoint).toBe(
      "https://echo.hoppscotch.io/api/process/insert"
    )
    expect(actual.body.contentType).toBe("application/json")

    const parsedBody = JSON.parse(actual.body.body)
    expect(parsedBody.insertProcessDto.bpmnXmlString).toContain("<?xml")
    expect(parsedBody.insertProcessDto.bpmnXmlString).toContain(
      "bpmn2:definitions"
    )
    expect(JSON.parse(parsedBody.formSaveDTO.formProps)).toEqual({ list: [] })
  })

  test("does not drop JSON body for -d with many headers", () => {
    const command = `curl 'https://echo.hoppscotch.io/api/chat/completions' -d '{"response_format":{"type":"json_object"},"messages":[{"content":"Translate array of texts from en into zh and return JSON result with the same array length, do not add any additional text, and do not return code blocks, such as: {\\"translations\\": [\\"translation of input text 1\\", ...]}","role":"system"},{"content":"[\\"Epic Games CEO Tim Sweeney argues banning Twitter over its ability to AI-generate pornographic images of minors is just '''gatekeepers''' attempting to '''censor all of their political opponents'''\\"]","role":"user"}],"model":"gpt-translate","temperature":0.30000001192092896}' -H ':authority: echo.hoppscotch.io' -H 'accept: */*' -H 'content-type: application/json' -H 'accept-language: en-US;q=1.0, zh-Hans-US;q=0.9' -H 'authorization: Bearer <redacted>' -H 'accept-encoding: br;q=1.0, gzip;q=0.9, deflate;q=0.8' -H 'user-agent: TranslationExtension/1.14.5 (org.lesslab.relingo.TranslationExtension; build:104; iOS 26.2.0) Alamofire/5.10.2' -H 'priority: u=3, i' --compressed`

    const actual = parseCurlToHoppRESTReq(command)

    expect(actual.method).toBe("POST")
    expect(actual.endpoint).toBe(
      "https://echo.hoppscotch.io/api/chat/completions"
    )
    expect(actual.body.contentType).toBe("application/json")

    const parsedBody = JSON.parse(actual.body.body)
    expect(parsedBody.model).toBe("gpt-translate")
    expect(parsedBody.temperature).toBe(0.30000001192092896)
    expect(parsedBody.response_format).toEqual({ type: "json_object" })
    expect(parsedBody.messages).toHaveLength(2)
    expect(parsedBody.messages[0].role).toBe("system")
    expect(parsedBody.messages[0].content).toBe(
      `Translate array of texts from en into zh and return JSON result with the same array length, do not add any additional text, and do not return code blocks, such as: {"translations": ["translation of input text 1", ...]}`
    )
    expect(parsedBody.messages[1].role).toBe("user")
    expect(parsedBody.messages[1].content).toBe(
      `["Epic Games CEO Tim Sweeney argues banning Twitter over its ability to AI-generate pornographic images of minors is just '''gatekeepers''' attempting to '''censor all of their political opponents'''"]`
    )
  })

  test("preserves -d POST without -G as form-urlencoded", () => {
    const command = `curl -X POST 'https://example.com/submit' -d 'name=alice&role=admin'`

    const actual = parseCurlToHoppRESTReq(command)

    expect(actual.method).toBe("POST")
    expect(actual.endpoint).toBe("https://example.com/submit")
    expect(actual.body.contentType).toBe("application/x-www-form-urlencoded")
    expect(actual.body.body).toBe("name: alice\nrole: admin")
  })

  test("does not intercept -d inside a quoted header value", () => {
    const command = `curl 'https://example.com/api' -H 'X-Custom: -d {"fake":1}' -d '{"real":true}'`

    const actual = parseCurlToHoppRESTReq(command)

    expect(actual.method).toBe("POST")
    expect(actual.endpoint).toBe("https://example.com/api")
    expect(actual.body.contentType).toBe("application/json")
    expect(JSON.parse(actual.body.body)).toEqual({ real: true })

    const customHeader = actual.headers.find((h) => h.key === "X-Custom")
    expect(customHeader).toBeDefined()
    expect(customHeader.value).toBe(`-d {"fake":1}`)
  })

  for (const [i, { command, response }] of samples.entries()) {
    test(`for sample #${i + 1}:\n\n${command}`, () => {
      const actual = parseCurlToHoppRESTReq(command)

      /**
       * An object possibly carrying an internal reference id.
       * @typedef {object} RefIdCarrier
       * @property {unknown} [_ref_id]
       */

      /**
       * @template {object} T
       * @param {T & RefIdCarrier} obj
       * @returns {Omit<T, "_ref_id">}
       */
      const stripRefId = (obj) => {
        const clone = { ...obj }
        delete clone._ref_id
        return clone
      }

      // Strip off _ref_id added by makeRESTRequest for equality check because it is generated randomly
      expect(stripRefId(actual)).toEqual(stripRefId(response))
    })
  }
})
