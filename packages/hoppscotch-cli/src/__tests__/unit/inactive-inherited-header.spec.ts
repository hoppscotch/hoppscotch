import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createServer, IncomingHttpHeaders, Server } from "http";
import { AddressInfo } from "net";
import { HoppCollection, makeRESTRequest } from "@hoppscotch/data";

import { preProcessRequest } from "../../utils/request";
import { collectionsRunner } from "../../utils/collections";

const header = (key: string, value: string, active = true) => ({
  key,
  value,
  active,
});

const collection = (over: Partial<HoppCollection>): HoppCollection =>
  ({
    v: 12,
    name: "Coll",
    folders: [],
    requests: [],
    headers: [],
    auth: { authType: "none", authActive: false },
    variables: [],
    preRequestScript: "",
    testScript: "",
    ...over,
  }) as unknown as HoppCollection;

describe("inactive child header vs inherited collection header", () => {
  test("preProcessRequest keeps the active parent header when the request disables the same key", () => {
    const req = makeRESTRequest({
      name: "r",
      headers: [header("X-Token", "child", false)],
    });
    const out = preProcessRequest(
      req,
      collection({ headers: [header("X-Token", "parent")] })
    );
    const sent = out.headers.filter((h) => h.active && h.key === "X-Token");
    expect(sent.map((h) => h.value)).toEqual(["parent"]);
  });

  test("preProcessRequest lets an active request header override the parent header", () => {
    const req = makeRESTRequest({
      name: "r",
      headers: [header("X-Token", "child")],
    });
    const out = preProcessRequest(
      req,
      collection({ headers: [header("X-Token", "parent")] })
    );
    const sent = out.headers.filter((h) => h.active && h.key === "X-Token");
    expect(sent.map((h) => h.value)).toEqual(["child"]);
  });

  describe("collectionsRunner", () => {
    let server: Server;
    let url: string;
    const received: IncomingHttpHeaders[] = [];

    beforeAll(async () => {
      server = createServer((req, res) => {
        received.push(req.headers);
        res.setHeader("content-type", "application/json");
        res.end("{}");
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve)
      );
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const run = async (coll: HoppCollection) => {
      received.length = 0;
      await collectionsRunner({
        collections: [coll],
        envs: { global: [], selected: [] },
      } as never);
      expect(received).toHaveLength(1);
      return received[0];
    };

    test("sends the parent header when a request disables the same key", async () => {
      const headers = await run(
        collection({
          headers: [header("X-Token", "parent")],
          requests: [
            makeRESTRequest({
              name: "r",
              endpoint: url,
              headers: [header("X-Token", "child", false)],
            }),
          ],
        })
      );
      expect(headers["x-token"]).toBe("parent");
    });

    test("sends the parent header when a folder disables the same key", async () => {
      const headers = await run(
        collection({
          headers: [header("X-Token", "parent")],
          folders: [
            collection({
              name: "Folder",
              headers: [header("X-Token", "folder", false)],
              requests: [
                makeRESTRequest({ name: "r", endpoint: url, headers: [] }),
              ],
            }),
          ],
        })
      );
      expect(headers["x-token"]).toBe("parent");
    });

    test("lets an active folder header override the parent header", async () => {
      const headers = await run(
        collection({
          headers: [header("X-Token", "parent")],
          folders: [
            collection({
              name: "Folder",
              headers: [header("X-Token", "folder")],
              requests: [
                makeRESTRequest({ name: "r", endpoint: url, headers: [] }),
              ],
            }),
          ],
        })
      );
      expect(headers["x-token"]).toBe("folder");
    });
  });
});
