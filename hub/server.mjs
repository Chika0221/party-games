/** 入口を1つにまとめる HTTP サーバー。/<ゲーム名>/ 以下を、動いているゲームへ中継する。 */
import { createServer, request } from "node:http";
import { gamePage, listPage, messagePage } from "./pages.mjs";
import { Parties } from "./parties.mjs";

/** @typedef {import("node:http").IncomingMessage} Req */
/** @typedef {import("node:http").ServerResponse} Res */
/** @typedef {import("./games.mjs").Game} Game */
/** @typedef {import("./supervisor.mjs").Slot} Slot */

/** 接続ごとのヘッダー。中継先には渡さない。 */
const HOP_HEADERS = ["connection", "keep-alive", "proxy-connection", "proxy-authorization", "te", "trailer", "expect"];

/** @param {Req} req @param {boolean} [upgrade] */
function forwardHeaders(req, upgrade = false) {
  const headers = { ...req.headers };
  for (const name of HOP_HEADERS) delete headers[name];
  if (upgrade) headers.connection = "Upgrade";
  else delete headers.upgrade;
  const { "x-forwarded-for": from, "x-forwarded-proto": proto, "x-forwarded-host": host } = req.headers;
  headers["x-forwarded-for"] = [from, req.socket.remoteAddress].filter(Boolean).join(", ");
  headers["x-forwarded-proto"] = proto ?? "http";
  headers["x-forwarded-host"] = host ?? req.headers.host;
  return headers;
}

/** 別のサイトのページから、ゲームを起動したり止めたりさせない。 @param {Req} req */
function isSameOrigin(req) {
  const site = req.headers["sec-fetch-site"];
  if (site) return site === "same-origin";
  // http の LAN では Sec-Fetch-Site が付かない。
  try {
    return new URL(req.headers.origin ?? "").host === req.headers.host;
  } catch {
    return false;
  }
}

/** @param {Req} req */
const wantsPage = (req) => ["GET", "HEAD"].includes(req.method ?? "") && (req.headers.accept ?? "").includes("text/html");

/** @param {Req} req @param {Res} res @param {number} status @param {string} type @param {string} body */
function send(req, res, status, type, body) {
  // ハブが本文を読むことはない。送られてきたら、受け取らずに切る。
  const hasBody = req.headers["transfer-encoding"] !== undefined || Number(req.headers["content-length"] ?? 0) > 0;
  res.writeHead(status, {
    "Content-Type": `${type}; charset=utf-8`,
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    ...(hasBody && { Connection: "close" }),
  });
  res.end(req.method === "HEAD" ? undefined : body);
  if (hasBody && !req.complete) {
    req.resume();
    setTimeout(() => req.destroy(), 1000).unref();
  }
}

/** @param {Req} req @param {Res} res @param {number} status @param {object} body */
const sendJson = (req, res, status, body) => send(req, res, status, "application/json", JSON.stringify(body));

/** @param {{ games: Game[], supervisor: import("./supervisor.mjs").Supervisor, parties?: Parties }} options */
export function createHub({ games, supervisor, parties = new Parties() }) {
  const byName = new Map(games.map((game) => [game.name, game]));

  /** @param {string | undefined} url */
  function findGame(url) {
    const name = /^\/([a-z][a-z0-9-]*)(?=[/?]|$)/.exec(url ?? "")?.[1];
    return name ? byName.get(name) : undefined;
  }

  /** @param {Req} req @param {Res} res @param {Slot} slot */
  function relay(req, res, slot) {
    slot.requests++;
    slot.lastSeen = Date.now();
    const upstream = request(
      { host: "127.0.0.1", port: slot.port, method: req.method, path: req.url, headers: forwardHeaders(req), agent: false },
      (reply) => {
        const headers = { ...reply.headers };
        for (const name of ["connection", "keep-alive", "transfer-encoding"]) delete headers[name];
        res.writeHead(reply.statusCode ?? 502, reply.statusMessage, headers);
        reply.pipe(res);
        reply.once("error", () => res.destroy());
      },
    );
    res.once("close", () => {
      slot.requests--;
      slot.lastSeen = Date.now();
      upstream.destroy();
    });
    upstream.on("error", () => {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) res.destroy();
      else if (wantsPage(req)) send(req, res, 502, "text/html", messagePage("ゲームにつながりませんでした", "もう一度読み込んでください。"));
      else sendJson(req, res, 502, { error: "unavailable" });
    });
    req.pipe(upstream);
  }

  /** 作った部屋を、司会者の集まりの今の部屋にする。印は、記録に残りやすい URL ではなくヘッダーで受け取る。
   * @param {Req} req @param {Res} res @param {URL} url */
  function register(req, res, url) {
    const game = url.searchParams.get("game") ?? "";
    if (!byName.has(game)) return sendJson(req, res, 404, { status: "failed" });
    // 部屋は動いているゲームでしか作れない。
    const slot = supervisor.running(game);
    if (!slot) return sendJson(req, res, 409, { status: "failed" });
    const result = parties.register(req.headers["x-party-key"], { game, room: url.searchParams.get("room") ?? "" }, slot.id);
    if (result.status === "ok") return sendJson(req, res, 200, result);
    return sendJson(req, res, result.status === "taken" ? 409 : 400, { status: "failed" });
  }

  /**
   * 部屋に残った参加者と大画面への答え。ゲームは起動せず、使われているとも数えない。
   * ended は、部屋を作ったときのゲームが終わったか。next は、動いているゲームにある別の部屋だけを返す。
   * @param {URL} url
   */
  function nextOf(url) {
    const game = url.searchParams.get("game") ?? "";
    const found = parties.find({ game, room: url.searchParams.get("room") ?? "" });
    if (!found) return { known: false, running: false, ended: false, next: null };
    const slot = supervisor.running(game);
    const next = found.next && supervisor.running(found.next.game) ? found.next : null;
    return { known: true, running: slot !== null, ended: slot?.id !== found.run, next };
  }

  /** 画面からの頼みごと。本文は使わない。 @param {Req} req @param {Res} res @param {URL} url */
  async function control(req, res, url) {
    if (req.method !== "POST") return sendJson(req, res, 405, { status: "failed" });
    if (!isSameOrigin(req)) return sendJson(req, res, 403, { status: "failed" });
    if (url.pathname === "/_hub/party") return register(req, res, url);
    if (url.pathname === "/_hub/open") {
      const game = byName.get(url.searchParams.get("game") ?? "");
      if (!game) return sendJson(req, res, 404, { status: "failed" });
      return sendJson(req, res, 200, await supervisor.open(game, url.searchParams.get("replace")));
    }
    if (url.pathname === "/_hub/end") {
      const ended = await supervisor.end(url.searchParams.get("id") ?? "");
      return sendJson(req, res, 200, { status: ended ? "ended" : "gone" });
    }
    return sendJson(req, res, 404, { status: "failed" });
  }

  const server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0];
    if (path === "/healthz") return send(req, res, 200, "text/plain", "ok");
    // アイコンのないゲームのページから、ブラウザが自動で取りに来る。
    if (path === "/favicon.ico") return void res.writeHead(204, { "Cache-Control": "max-age=86400" }).end();
    if (path === "/robots.txt") return send(req, res, 200, "text/plain", "User-agent: *\nDisallow: /\n");
    if (path === "/_hub/running") return sendJson(req, res, 200, supervisor.list());
    if (path === "/_hub/next") return sendJson(req, res, 200, nextOf(new URL(req.url ?? "", "http://hub")));
    if (path.startsWith("/_hub/")) return void control(req, res, new URL(req.url ?? "", "http://hub"));
    if (path === "/") return send(req, res, 200, "text/html", listPage(games, supervisor.list()));

    const game = findGame(req.url);
    if (!game) return send(req, res, 404, "text/html", messagePage("ページが見つかりません", "URL が正しいか確かめてください。"));
    const slot = supervisor.running(game.name);
    if (slot) return relay(req, res, slot);
    // ここでは起動しない。起動はページのボタンから頼む。リンクのプレビューや、開いたままの
    // 古い画面の再接続で、終わったゲームが動き出したり、次のゲームをふさいだりしないようにするため。
    if (wantsPage(req)) return send(req, res, 200, "text/html", gamePage(game));
    sendJson(req, res, 503, { error: "not_running" });
  });
  // 大きな素材を遅い回線で送っても、途中で切らない。
  server.requestTimeout = 0;

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    const game = findGame(req.url);
    const slot = game && supervisor.running(game.name);
    if (!slot) return socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");

    slot.sockets++;
    slot.lastSeen = Date.now();
    const upstream = request({
      host: "127.0.0.1", port: slot.port, method: req.method, path: req.url, headers: forwardHeaders(req, true), agent: false,
    });
    socket.once("close", () => {
      slot.sockets--;
      slot.lastSeen = Date.now();
      upstream.destroy();
    });
    upstream.once("upgrade", (reply, peer, peerHead) => {
      const lines = [`HTTP/1.1 ${reply.statusCode} ${reply.statusMessage}`];
      for (let i = 0; i < reply.rawHeaders.length; i += 2) lines.push(`${reply.rawHeaders[i]}: ${reply.rawHeaders[i + 1]}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (peerHead.length) socket.write(peerHead);
      if (head.length) peer.write(head);
      peer.on("error", () => socket.destroy());
      peer.once("close", () => socket.destroy());
      socket.once("close", () => peer.destroy());
      peer.pipe(socket);
      socket.pipe(peer);
    });
    // 断られたときは、その返事を伝えて閉じる。
    upstream.once("response", (reply) => {
      reply.resume();
      socket.end(`HTTP/1.1 ${reply.statusCode} ${reply.statusMessage}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    });
    upstream.on("error", () => socket.destroy());
    upstream.end();
  });

  return server;
}
