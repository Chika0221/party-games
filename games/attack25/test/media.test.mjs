import assert from "node:assert/strict";
import { request } from "node:http";
import test from "node:test";
import { parseRange, sniff } from "../server/media.mjs";
import { sleep, start } from "./helper.mjs";

const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(92, 7)]);
const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(97)]);

test("先頭のバイトだけで形式を決め、SVGとHTMLを断る", () => {
  const pad = (text) => Buffer.concat([Buffer.from(text, "latin1"), Buffer.alloc(20)]);
  const type = (text) => sniff(pad(text))?.type ?? null;
  assert.equal(type("\xff\xd8\xff\xe0"), "image/jpeg");
  assert.equal(type("GIF89a"), "image/gif");
  assert.equal(type("RIFF\0\0\0\0WEBP"), "image/webp");
  assert.equal(type("RIFF\0\0\0\0WAVE"), "audio/wav");
  assert.equal(type("\0\0\0\x20ftypisom"), "video/mp4");
  assert.equal(type("\0\0\0\x20ftypM4A "), "audio/mp4");
  assert.equal(type("\x1aE\xdf\xa3"), "video/webm");
  assert.equal(type("\xff\xfb\x90"), "audio/mpeg");
  assert.equal(type("\xff\xf1\x50"), "audio/aac");
  for (const bad of ["<svg xmlns=", "<!DOCTYPE html>", "<html>", "%PDF-1.7", "PK\x03\x04", "\0\0\0\x20ftypheic", ""]) {
    assert.equal(type(bad), null, bad);
  }
  assert.equal(sniff(Buffer.from("GIF89a")), null);
});

test("Range を読む", () => {
  assert.equal(parseRange(undefined, 10), null);
  assert.equal(parseRange("bytes=0-1,3-4", 10), null);
  assert.deepEqual(parseRange("bytes=2-", 10), { start: 2, end: 9 });
  assert.deepEqual(parseRange("bytes=2-99", 10), { start: 2, end: 9 });
  assert.deepEqual(parseRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.equal(parseRange("bytes=10-", 10), "invalid");
});

test("アップロードした素材を、安全なヘッダーと Range 付きで返す", async (t) => {
  const { base, upload, createRoom } = await start(t);
  const { status, id, kind } = await upload(await createRoom(), PNG, { "x-file-name": encodeURIComponent("絵.html") });
  assert.deepEqual([status, kind], [201, "image"]);
  assert.match(id, /^[0-9a-f]{32}$/);

  const whole = await fetch(`${base}/media/${id}`);
  assert.equal(whole.headers.get("content-type"), "image/png");
  assert.equal(whole.headers.get("x-content-type-options"), "nosniff");
  assert.match(whole.headers.get("content-security-policy"), /sandbox/);
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), PNG);

  const part = await fetch(`${base}/media/${id}`, { headers: { range: "bytes=1-3" } });
  assert.deepEqual([part.status, part.headers.get("content-range"), await part.text()], [206, "bytes 1-3/100", "PNG"]);
  const outside = await fetch(`${base}/media/${id}`, { headers: { range: "bytes=100-" } });
  assert.deepEqual([outside.status, outside.headers.get("content-range")], [416, "bytes */100"]);

  assert.equal((await fetch(`${base}/media/${"0".repeat(32)}`)).status, 404);
  assert.equal((await fetch(`${base}/media/../x`)).status, 299);
  assert.equal((await fetch(`${base}/media/x`)).status, 404);
  assert.equal((await fetch(`${base}/mediax`)).status, 299);
});

test("別サイトからの送信、未対応の形式、上限超えを断る", async (t) => {
  const { media, upload: send, createRoom } = await start(t, { limits: { maxBytes: 150, totalBytes: 250, maxCount: 3 } });
  const room = await createRoom();
  const upload = (body, headers) => send(room, body, headers);
  assert.equal((await upload(PNG, { origin: "https://evil.example" })).status, 403);
  assert.equal((await upload(PNG, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await upload(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).status, 415);
  assert.equal((await upload(Buffer.from("x"))).status, 415);
  assert.equal((await upload(Buffer.concat([PNG, PNG]))).status, 413);
  assert.equal(media.usedBytes, 0);
  assert.equal((await upload(PNG)).status, 201);
  assert.equal((await upload(MP3)).status, 201);
  assert.equal((await upload(PNG)).status, 409);
  assert.equal(media.usedBytes, 200);
  assert.equal((await upload(PNG.subarray(0, 20))).status, 201);
  assert.match((await upload(PNG.subarray(0, 20))).message, /3件/);
  for (const { id } of media.list()) media.delete(id);
  assert.deepEqual([media.usedBytes, media.receiving], [0, 0]);
});

test("素材の登録は、部屋を作った端末だけができる", async (t) => {
  const { media, upload, createRoom } = await start(t);
  assert.equal((await upload(null, PNG)).status, 403);
  const room = await createRoom();
  assert.equal((await upload(null, PNG)).status, 403);
  assert.equal((await upload({ code: room.code, token: "x".repeat(32) }, PNG)).status, 403);
  assert.equal((await upload({ code: "ZZZZ", token: room.token }, PNG)).status, 403);
  assert.deepEqual([media.usedBytes, media.receiving], [0, 0]);
  assert.equal((await upload(room, PNG)).status, 201);
  await sleep(50);
  assert.equal(room.host.last().assets.length, 1);
});

test("受信中に部屋が閉じたら、素材を残さない", async (t) => {
  const { media, http, base, createRoom } = await start(t);
  const room = await createRoom();
  const req = stream(base, room);
  const response = new Promise((resolve) => req.on("response", resolve));
  req.write(PNG);
  await sleep(50);
  assert.equal(media.receiving, 1);
  await room.host.ask("close_room", {});
  await createRoom();
  req.end(PNG);
  assert.equal((await response).statusCode, 403);
  assert.deepEqual([media.usedBytes, media.receiving, media.list().length], [0, 0, 0]);
  assert.ok(http.listening);
});

/** 長さを知らせずに少しずつ送る */
function stream(base, { code, token }) {
  const headers = { origin: base, "x-room-code": code, "x-host-token": token };
  const req = request(`${base}/media`, { method: "POST", headers });
  req.on("error", () => {});
  return req;
}

test("長さを隠した送信も、受信中に上限で打ち切る", async (t) => {
  const { media, base, createRoom } = await start(t, { limits: { maxBytes: 1000 } });
  const req = stream(base, await createRoom());
  const response = new Promise((resolve) => req.on("response", resolve));
  const closed = new Promise((resolve) => req.on("close", resolve));
  req.write(PNG);
  const timer = setInterval(() => req.write(Buffer.alloc(500)), 5);
  assert.equal((await response).statusCode, 413);
  assert.deepEqual([media.usedBytes, media.receiving], [0, 0]);
  await closed;
  clearInterval(timer);
});

test("途中で切れた送信は、容量を戻す", async (t) => {
  const { media, base, createRoom } = await start(t);
  const req = stream(base, await createRoom());
  req.write(PNG);
  await sleep(50);
  assert.deepEqual([media.usedBytes, media.receiving], [100, 1]);
  req.destroy();
  await sleep(50);
  assert.deepEqual([media.usedBytes, media.receiving, media.list().length], [0, 0, 0]);
});

test("素材の情報は、参加者には一度も届かない", async (t) => {
  const { upload, createRoom, enter } = await start(t);
  const room = await createRoom();
  const { host } = room;
  const [board, player] = [await enter("projector", room.code), await enter("player", room.code)];
  const { id } = await upload(room, MP3, { "x-file-name": "secret-title.mp3" });
  const shown = { questionText: "この曲は？", answerText: "A", format: "music", media: `upload:${id}` };
  assert.equal((await host.act("updateQuestion", shown)).ok, true);

  // 音を出す大画面がなければ始められない
  assert.equal((await host.act("playMedia")).ok, false);
  await board.act("enableSound");
  await board.act("mediaStatus", { seq: board.last().media.seq, status: "ready", duration: 60 });
  assert.equal((await host.act("playMedia")).ok, true);
  await sleep(50);

  assert.equal(host.last().assets[0].name, "secret-title.mp3");
  assert.deepEqual(host.last().boards.map((b) => [b.sound, b.status]), [[true, "ready"]]);
  assert.equal(board.last().media.ref, `upload:${id}`);
  assert.ok(!JSON.stringify(board.states).includes("secret-title"));
  const seen = JSON.stringify(player.states);
  for (const secret of [id, "secret-title", board.id, "boards"]) assert.ok(!seen.includes(secret));
  assert.equal(player.last().format, "music");

  // 出題中の素材は消せない。クリアすれば消せて、その後の出題は断る
  assert.equal((await host.act("deleteAsset", { id })).ok, false);
  await host.act("updateQuestion", { questionText: "", answerText: "", showAnswer: false });
  assert.equal((await host.act("deleteAsset", { id })).ok, true);
  assert.match((await host.act("updateQuestion", shown)).message, /もう一度アップロード/);
});

test("音を出すのは最後に有効にした1画面だけで、閉じたら他の画面に移る", async (t) => {
  const { createRoom, enter } = await start(t);
  const { code } = await createRoom();
  const [a, b] = [await enter("projector", code), await enter("projector", code)];
  assert.equal(a.last().sound, null);
  await a.act("enableSound");
  await b.act("enableSound");
  await sleep(50);
  assert.deepEqual([a.last().sound, b.last().sound], ["other", "self"]);
  b.close();
  await sleep(50);
  assert.equal(a.last().sound, "self");
});

test("隠し絵はサーバーの時計で進み、無関係な操作では間隔が変わらない", async (t) => {
  const { createRoom } = await start(t);
  const { host } = await createRoom();
  await host.act("updateQuestion", { questionText: "Q", format: "hidden", media: "https://example.com/a.png" });
  await host.act("setRevealSeconds", { seconds: 1 });
  await host.act("playMedia");
  for (let i = 0; i < 8; i++) {
    await sleep(150);
    await host.act("resetBuzzer");
  }
  assert.equal(host.last().media.opened.length, 1);
  await host.act("updateQuestion", { questionText: "", answerText: "", showAnswer: false });
  await sleep(1100);
  assert.equal(host.last().media, null);
});
