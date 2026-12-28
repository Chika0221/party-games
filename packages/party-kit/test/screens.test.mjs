import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { serveBuilt } from "../server/index.mjs";

let root;
const servers = [];

before(async () => {
  root = await mkdtemp(join(tmpdir(), "party-kit-"));
  await mkdir(join(root, "dist/assets"), { recursive: true });
  await writeFile(join(root, "dist/index.html"), "INDEX");
  await writeFile(join(root, "dist/assets/a-123.js"), "SCRIPT");
  await writeFile(join(root, "secret.json"), "SECRET");
});
after(async () => {
  for (const server of servers) server.close();
  await rm(root, { recursive: true, force: true });
});

/** fetch は ../ を先に片付けてしまうので、URL をそのまま送る。 */
async function open(options) {
  const server = createServer(serveBuilt(options));
  servers.push(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (path, method = "GET") =>
    new Promise((resolve, reject) => {
      const { port } = server.address();
      const req = request({ host: "127.0.0.1", port, path, method, agent: false }, async (res) => {
        let text = "";
        for await (const chunk of res) text += chunk;
        resolve({ status: res.statusCode, text, cache: res.headers["cache-control"] });
      });
      req.on("error", reject).end();
    });
}

test("どの画面の URL にも index.html を返し、変わらないファイルだけを長く保存させる", async () => {
  const get = await open({ dir: join(root, "dist") });
  for (const path of ["/", "/admin?room=ACDE", "/player", "/projector"]) {
    assert.deepEqual(await get(path), { status: 200, text: "INDEX", cache: "no-cache" }, path);
  }
  const script = await get("/assets/a-123.js");
  assert.equal(script.text, "SCRIPT");
  assert.match(script.cache, /immutable/);
  assert.equal((await get("/assets/none.js")).status, 404);
  assert.equal((await get("/", "POST")).status, 405);
});

test("dist の外のファイルは返さない", async () => {
  const get = await open({ dir: join(root, "dist") });
  for (const path of ["/../secret.json", "/%2e%2e/secret.json", "/..%2fsecret.json", "/assets/../../secret.json"]) {
    assert.ok(!(await get(path)).text.includes("SECRET"), path);
  }
});

test("ハブの /ゲーム名 の下でも動く", async () => {
  const get = await open({ dir: join(root, "dist"), basePath: "/my-game" });
  for (const path of ["/my-game", "/my-game/", "/my-game?x=1", "/my-game/admin?room=ACDE"]) {
    assert.equal((await get(path)).text, "INDEX", path);
  }
  assert.equal((await get("/my-game/assets/a-123.js")).text, "SCRIPT");
  assert.equal((await get("/my-game2/admin")).status, 404);
});

test("ビルドしていなければ、そのことを伝える", async () => {
  const get = await open({ dir: join(root, "none") });
  const { status, text } = await get("/admin");
  assert.equal(status, 503);
  assert.match(text, /npm run build/);
});
