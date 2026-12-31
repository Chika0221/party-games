import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { KINDS, loadGames } from "../games.mjs";
import { Parties } from "../parties.mjs";
import { createHub } from "../server.mjs";
import { Supervisor } from "../supervisor.mjs";

const dir = join(import.meta.dirname, "fixture");
const games = ["alpha", "beta", "slow", "broken"].map((name) => ({
  name, dir, server: "game.mjs", title: `題名<${name}>`, description: "説明", people: "2人",
  kind: KINDS[0], players: { min: 2, max: 8 }, steps: ["手順<1>"], links: [{ label: "開く", path: "/" }],
}));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await sleep(50);
  }
  assert.fail("時間内に終わりませんでした");
}

/** ハブを立て、テストが終わったら子プロセスごと片付ける。 */
async function setup(t, options = {}) {
  const temp = mkdtempSync(join(tmpdir(), "party-hub-"));
  process.env.HUB_TEST_LOG = join(temp, "log");
  const supervisor = new Supervisor({ graceMs: 0, idleMs: 0, ...options });
  const server = createHub({ games, supervisor });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await supervisor.close();
    server.closeAllConnections();
    server.close();
    rmSync(temp, { recursive: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, headers = { origin: base }) => fetch(base + path, { method: "POST", headers });
  return {
    base, post, supervisor,
    open: async (game, replace = "") => (await post(`/_hub/open?game=${game}&replace=${replace}`)).json(),
    end: async (id) => (await post(`/_hub/end?id=${id}`)).json(),
    page: (path) => fetch(base + path, { headers: { accept: "text/html" } }),
    party: async (key, game, room, headers = {}) => {
      const response = await post(`/_hub/party?game=${game}&room=${room}`, { origin: base, "x-party-key": key, ...headers });
      return { code: response.status, ...(await response.json()) };
    },
    next: async (game, room) => (await fetch(`${base}/_hub/next?game=${game}&room=${room}`)).json(),
    log: () => { try { return readFileSync(join(temp, "log"), "utf8").trim().split("\n"); } catch { return []; } },
  };
}

/** upgrade を頼む。つながれば socket を、断られれば状態番号を返す。 */
function upgrade(base, path) {
  return new Promise((resolve, reject) => {
    const req = request(base + path, { headers: { connection: "Upgrade", upgrade: "echo" } });
    req.once("upgrade", (_res, socket, head) => {
      socket.on("error", () => {});
      let text = head.toString();
      socket.on("data", (chunk) => { text += chunk; });
      resolve({ socket, text: () => text });
    });
    req.once("response", (res) => { res.resume(); resolve({ status: res.statusCode }); });
    req.once("error", reject);
    req.end();
  });
}

test("一覧・ヘルスチェック・知らない名前では、ゲームを起動しない", async (t) => {
  const hub = await setup(t);
  assert.equal(await (await fetch(`${hub.base}/healthz`)).text(), "ok");
  const list = await (await hub.page("/")).text();
  assert.match(list, /題名&lt;alpha&gt;/);
  assert.doesNotMatch(list, /題名<alpha>/);
  assert.match(list, /<li>手順&lt;1&gt;<\/li>/);
  assert.match(list, /data-min="2" data-max="8"/);
  // JavaScript がなくても、全部のゲームが見える。
  assert.equal(list.match(/<li class="game" data-kind/g)?.length, games.length);
  // 埋め込んだスクリプトが、文として正しいか。
  new Function(/<script>([\s\S]*)<\/script>/.exec(list)[1]);
  for (const path of ["/nothing", "/nothing/x", "/ALPHA", "/alphabet", "/__proto__", "/constructor", "/%61lpha"]) {
    assert.equal((await hub.page(path)).status, 404, path);
  }
  assert.deepEqual(hub.log(), []);
});

test("動いていないゲームは、ページを開いただけでは起動せず、画面以外は断る", async (t) => {
  const hub = await setup(t);
  assert.match(await (await hub.page("/alpha/player?room=ABCD")).text(), /ゲームを起動する/);
  assert.equal((await fetch(`${hub.base}/alpha/socket.io/?EIO=4&transport=polling`)).status, 503);
  assert.equal((await upgrade(hub.base, "/alpha/socket.io/?transport=websocket")).status, 503);
  assert.deepEqual(hub.log(), []);
});

test("同時に頼まれても1回だけ起動し、URL とヘッダーをそのまま渡す", async (t) => {
  const hub = await setup(t);
  const results = await Promise.all(Array.from({ length: 5 }, () => hub.open("alpha")));
  assert.ok(results.every(({ status }) => status === "ready"));
  assert.deepEqual(hub.log(), ["/alpha start"]);

  const response = await fetch(`${hub.base}/alpha/x?y=1`, { headers: { "x-forwarded-proto": "https", "x-forwarded-for": "203.0.113.1" } });
  const seen = await response.json();
  assert.equal(seen.url, "/alpha/x?y=1");
  assert.equal(seen.headers.host, new URL(hub.base).host);
  assert.equal(seen.headers["x-forwarded-proto"], "https");
  assert.equal(seen.headers["x-forwarded-for"], "203.0.113.1, 127.0.0.1");
  assert.deepEqual(response.headers.getSetCookie(), ["a=1", "b=2"]);

  const size = 5 * 1024 * 1024;
  assert.equal(await (await fetch(`${hub.base}/alpha/upload`, { method: "POST", body: new Uint8Array(size) })).text(), String(size));
});

test("WebSocket を両方向に中継し、断られた接続も伝える", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  const { socket, text } = await upgrade(hub.base, "/alpha/socket.io/");
  socket.write(" world");
  await until(() => text() === "hello world");
  assert.equal(hub.supervisor.list()[0].sockets, 1);
  assert.equal((await upgrade(hub.base, "/alpha/refuse")).status, 400);
  socket.destroy();
  await until(() => hub.supervisor.list()[0].sockets === 0);
});

test("つながっている人がいるゲームは止めず、何度頼まれても影響しない", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  const { socket, text } = await upgrade(hub.base, "/alpha/socket.io/");
  for (let i = 0; i < 3; i++) {
    const { status, waitMs, running } = await hub.open("beta", hub.supervisor.list()[0].id);
    assert.deepEqual([status, waitMs, running.name], ["busy", null, "alpha"]);
    assert.equal((await hub.page("/beta")).status, 200);
  }
  socket.write("!");
  await until(() => text() === "hello!");
  assert.deepEqual(hub.log(), ["/alpha start"]);
  socket.destroy();
});

test("誰もいなくなっても猶予の間は替えず、過ぎたら確かめてから替える", async (t) => {
  const hub = await setup(t, { graceMs: 600 });
  await hub.open("alpha");
  const { socket } = await upgrade(hub.base, "/alpha/socket.io/");
  socket.destroy();
  await until(() => hub.supervisor.list()[0].sockets === 0);
  const waiting = await hub.open("beta");
  assert.equal(waiting.status, "busy");
  assert.ok(waiting.waitMs > 0 && waiting.waitMs <= 600);
  await sleep(700);
  const asked = await hub.open("beta");
  assert.equal(asked.status, "confirm");
  assert.equal((await hub.open("beta", "違うID")).status, "confirm");
  assert.equal((await hub.open("beta", asked.running.id)).status, "ready");
  assert.deepEqual(hub.log(), ["/alpha start", "/alpha saved", "/beta start"]);
});

test("上限を増やすと、同時に動かせる", async (t) => {
  const hub = await setup(t, { maxGames: 2 });
  assert.equal((await hub.open("alpha")).status, "ready");
  assert.equal((await hub.open("beta")).status, "ready");
  assert.equal(hub.supervisor.list().length, 2);
});

test("終了すると、保存を待ってから止まり、猶予なしで次を開ける。古い画面の再接続では動き出さない", async (t) => {
  const hub = await setup(t, { graceMs: 60_000 });
  await hub.open("alpha");
  const { socket } = await upgrade(hub.base, "/alpha/socket.io/");
  const closed = new Promise((resolve) => socket.once("close", resolve));
  const [{ id, sockets }] = await (await fetch(`${hub.base}/_hub/running`)).json();
  assert.equal(sockets, 1);
  // 二重に押しても、終わりを待つだけ。
  const [first, second] = await Promise.all([hub.end(id), hub.end(id)]);
  assert.deepEqual([first.status, second.status], ["ended", "ended"]);
  await closed;
  assert.deepEqual(hub.log(), ["/alpha start", "/alpha saved"]);
  assert.equal((await upgrade(hub.base, "/alpha/socket.io/")).status, 503);
  assert.equal((await fetch(`${hub.base}/alpha/socket.io/?transport=polling`)).status, 503);
  await hub.page("/alpha/player?room=ABCD");
  assert.equal((await hub.open("beta")).status, "ready");
  assert.deepEqual(hub.log(), ["/alpha start", "/alpha saved", "/beta start"]);
});

test("確認している間に別のゲームや次の回へ替わっていたら、止めない", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  const [{ id }] = hub.supervisor.list();
  await hub.end(id);
  await hub.open("alpha");
  assert.equal((await hub.end(id)).status, "gone");
  assert.equal((await hub.end("")).status, "gone");
  assert.equal(hub.supervisor.list().length, 1);
});

test("起動の途中でも終了でき、すぐ別のゲームを開ける", async (t) => {
  const hub = await setup(t);
  const opening = hub.open("slow");
  await until(() => hub.supervisor.list().length === 1);
  const [{ id }] = hub.supervisor.list();
  const [ended, slow, beta] = await Promise.all([hub.end(id), opening, hub.open("beta")]);
  assert.deepEqual([ended.status, slow.status, beta.status], ["ended", "failed", "ready"]);
});

test("起動と終了は、同じサイトの画面から POST で頼まれたときだけ受ける", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  const [{ id }] = hub.supervisor.list();
  for (const path of [`/_hub/end?id=${id}`, "/_hub/open?game=beta"]) {
    assert.equal((await fetch(hub.base + path)).status, 405);
    assert.equal((await hub.post(path, {})).status, 403);
    assert.equal((await hub.post(path, { origin: "https://example.com" })).status, 403);
    assert.equal((await hub.post(path, { origin: hub.base, "sec-fetch-site": "cross-site" })).status, 403);
  }
  assert.equal((await hub.post("/_hub/open?game=nothing")).status, 404);
  assert.equal(hub.supervisor.list()[0].id, id);
});

test("送られた本文は受け取らずに切る", async (t) => {
  const hub = await setup(t);
  const closed = await new Promise((resolve) => {
    const req = request(`${hub.base}/_hub/end?id=x`, { method: "POST", headers: { origin: hub.base, "transfer-encoding": "chunked" } });
    const timer = setInterval(() => req.write("x".repeat(1024)), 20);
    req.on("error", () => {});
    req.on("close", () => { clearInterval(timer); resolve(true); });
    req.on("response", (res) => res.resume());
  });
  assert.ok(closed);
});

test("ゲームが落ちてもハブは動き続け、頼めば起動し直す", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  assert.equal((await hub.page("/alpha/crash")).status, 502);
  await until(() => hub.supervisor.list().length === 0);
  assert.equal((await hub.open("broken")).status, "failed");
  assert.equal((await hub.open("alpha")).status, "ready");
  assert.equal((await hub.page("/alpha")).status, 200);
});

test("起動に時間がかかりすぎたら諦めて、次を受け付ける", async (t) => {
  const hub = await setup(t, { startTimeoutMs: 300 });
  assert.equal((await hub.open("slow")).status, "failed");
  assert.equal(hub.supervisor.list().length, 0);
});

test("使われないゲームは止め、つながっているゲームは止めない", async (t) => {
  const hub = await setup(t, { idleMs: 300 });
  await hub.open("alpha");
  const { socket } = await upgrade(hub.base, "/alpha/socket.io/");
  await sleep(1000);
  assert.equal(hub.supervisor.list().length, 1);
  socket.destroy();
  await until(() => hub.supervisor.list().length === 0);
  await until(() => hub.log().includes("/alpha saved"));
});

const ALICE = "a".repeat(32);
const BOB = "b".repeat(32);

test("終わったゲームの部屋から、同じ集まりの次の部屋を答える", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  assert.deepEqual(await hub.party(ALICE, "alpha", "AAAA"), { code: 200, status: "ok", previous: null });
  assert.equal((await hub.party(BOB, "alpha", "CCCC")).code, 200);
  assert.deepEqual(await hub.next("alpha", "AAAA"), { known: true, running: true, ended: false, next: null });

  await hub.end(hub.supervisor.list()[0].id);
  assert.deepEqual(await hub.next("alpha", "AAAA"), { known: true, running: false, ended: true, next: null });
  await hub.open("beta");
  assert.deepEqual((await hub.party(ALICE, "beta", "DDDD")).previous, { game: "alpha", room: "AAAA" });
  assert.deepEqual((await hub.next("alpha", "AAAA")).next, { game: "beta", room: "DDDD" });
  // 別の集まりと、知らない部屋は巻き込まない。
  assert.equal((await hub.next("alpha", "CCCC")).next, null);
  assert.deepEqual(await hub.next("alpha", "EEEE"), { known: false, running: false, ended: false, next: null });

  // 次のゲームが止まっている間は案内しない。聞くだけでは起動もしない。
  await hub.end(hub.supervisor.list()[0].id);
  assert.equal((await hub.next("alpha", "AAAA")).next, null);
  assert.equal(hub.supervisor.list().length, 0);

  // 同じゲームに戻っても、最後の部屋に着き、そこからは動かない。
  await hub.open("alpha");
  await hub.party(ALICE, "alpha", "FFFF");
  assert.deepEqual(await hub.next("alpha", "AAAA"), { known: true, running: true, ended: true, next: { game: "alpha", room: "FFFF" } });
  assert.deepEqual((await hub.next("beta", "DDDD")).next, { game: "alpha", room: "FFFF" });
  assert.deepEqual(await hub.next("alpha", "FFFF"), { known: true, running: true, ended: false, next: null });
});

test("次の部屋を聞いても、ゲームを使っていることにならない", async (t) => {
  const hub = await setup(t);
  await hub.open("alpha");
  await hub.party(ALICE, "alpha", "AAAA");
  const slot = hub.supervisor.running("alpha");
  const { lastSeen } = slot;
  await sleep(20);
  await hub.next("alpha", "AAAA");
  assert.deepEqual([slot.lastSeen, slot.sockets, slot.requests], [lastSeen, 0, 0]);
});

test("部屋の登録は、同じサイトの正しい形だけを受け、ほかの集まりの部屋は奪えない", async (t) => {
  const hub = await setup(t);
  assert.equal((await hub.party(ALICE, "alpha", "AAAA")).code, 409, "動いていないゲーム");
  await hub.open("alpha");
  assert.equal((await hub.party(ALICE, "alpha", "AAAA")).code, 200);
  assert.deepEqual(await hub.party(BOB, "alpha", "AAAA"), { code: 409, status: "failed" });
  for (const [key, game, room, code] of [
    ["short", "alpha", "CCCC", 400], [ALICE, "alpha", "", 400], [ALICE, "alpha", "cccc", 400], [ALICE, "alpha", "CCCCC", 400],
    [ALICE, "alpha", "//ev", 400], [ALICE, "nothing", "CCCC", 404], [ALICE, "__proto__", "CCCC", 404],
  ]) assert.equal((await hub.party(key, game, room)).code, code, `${game}/${room}`);
  assert.equal((await hub.post("/_hub/party?game=alpha&room=CCCC")).status, 400, "印がない");
  assert.equal((await fetch(`${hub.base}/_hub/party?game=alpha&room=CCCC`, { headers: { "x-party-key": ALICE } })).status, 405);
  assert.equal((await hub.party(ALICE, "alpha", "CCCC", { origin: "https://example.com" })).code, 403);
  assert.equal((await hub.party(ALICE, "alpha", "CCCC", { "sec-fetch-site": "cross-site" })).code, 403);
  assert.equal((await hub.next("alpha", "CCCC")).known, false);
});

test("集まりと部屋の数に上限があり、期限が過ぎたら忘れる", () => {
  let now = 0;
  const parties = new Parties({ ttlMs: 100, maxParties: 2, maxRooms: 2, now: () => now });
  const at = (room) => ({ game: "alpha", room });
  parties.register(ALICE, at("AAAA"), "1");
  parties.register(ALICE, at("CCCC"), "1");
  // 送り直しで、古い部屋に戻らない。
  assert.equal(parties.register(ALICE, at("AAAA"), "1").status, "ok");
  assert.deepEqual(parties.find(at("AAAA")).next, at("CCCC"));
  parties.register(ALICE, at("DDDD"), "1");
  assert.equal(parties.find(at("AAAA")), null, "部屋の上限");
  assert.deepEqual(parties.find(at("CCCC")).next, at("DDDD"));
  now = 50;
  parties.register(BOB, at("EEEE"), "1");
  parties.register("c".repeat(32), at("FFFF"), "1");
  assert.equal(parties.find(at("DDDD")), null, "集まりの上限");
  assert.ok(parties.find(at("EEEE")));
  now = 150;
  assert.equal(parties.find(at("EEEE")), null, "期限");
});

test("終わったゲームのページは、参加者と大画面だけ次の部屋を待つ", async (t) => {
  const hub = await setup(t);
  const text = await (await hub.page("/alpha/player?room=AAAA")).text();
  // 埋め込んだスクリプトが、文として正しいか。
  new Function(/<script>([\s\S]*)<\/script>/.exec(text)[1]);
  assert.match(text, /_hub\/next/);
  assert.deepEqual(hub.log(), []);
});

test("games/ の全ゲームが、一覧に必要な項目を持っている", () => {
  const found = loadGames(join(import.meta.dirname, "../../games"));
  assert.ok(found.length > 0);
  assert.equal(new Set(found.map(({ title }) => title)).size, found.length);
});

test("動いているゲームは、絞り込みの外の先頭に1回だけ出す", async (t) => {
  const hub = await setup(t);
  await hub.open("beta");
  const list = await (await hub.page("/")).text();
  const [before, after] = list.split('id="list"');
  assert.match(before, /題名&lt;beta&gt;/);
  assert.match(before, /class="end"/);
  assert.doesNotMatch(after, /data-title|<h2>題名&lt;beta&gt;/);
  assert.match(after, /<h2>題名&lt;alpha&gt;/);
});

test("package.json の hub を読み、書き間違いは止める。絵はなくてもよい", (t) => {
  const root = mkdtempSync(join(tmpdir(), "party-hub-games-"));
  t.after(() => rmSync(root, { recursive: true }));
  const hub = {
    title: "題名", description: "説明", people: "2人", server: "server.mjs", links: [{ label: "開く", path: "/" }],
    kind: KINDS[1], players: { min: 2, max: 8 }, steps: ["集まる"],
  };
  const write = (name, change = {}) => {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "package.json"), JSON.stringify({ hub: { ...hub, ...change } }));
  };
  write("one");
  write("two", { kind: KINDS[0] });
  writeFileSync(join(root, "two", "hub.svg"), "<svg/>");
  assert.deepEqual(loadGames(root).map(({ name, picture }) => [name, picture]), [["two", "<svg/>"], ["one", undefined]]);
  for (const [change, message] of [
    [{ kind: "なぞ" }, /kind/], [{ players: undefined }, /players/], [{ players: { min: 5, max: 2 } }, /players/],
    [{ steps: [] }, /steps/], [{ steps: ["1", "2", "3", "4"] }, /steps/], [{ title: "" }, /title/],
  ]) {
    write("one", change);
    assert.throws(() => loadGames(root), message);
  }
});
