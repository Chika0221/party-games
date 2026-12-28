/** ゲームの子プロセスを、起動・停止・入れ替えする。通信の中継は server.mjs が受け持つ。 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { connect, createServer } from "node:net";
import { createInterface } from "node:readline";

const LOCAL = "127.0.0.1";
/** 無料プランの CPU では Next.js の起動に時間がかかる。 */
const START_TIMEOUT_MS = 180_000;
/** nannin-yes は保存に最長5秒かける。それより長く待つ。 */
const KILL_AFTER_MS = 10_000;

/** @typedef {import("./games.mjs").Game} Game */
/**
 * @typedef {object} Slot
 * @property {string} id 起動ごとに変わる。確認している間に別のゲームへ替わっても、取り違えて止めないため
 * @property {Game} game
 * @property {"starting" | "running" | "stopping"} state
 * @property {import("node:child_process").ChildProcess} child
 * @property {Promise<void>} exited
 * @property {number} port
 * @property {number} sockets 開いている WebSocket の数
 * @property {number} requests 処理中の HTTP の数
 * @property {number} lastSeen 最後に通信した時刻
 */
/** @typedef {{ id: string, name: string, title: string, sockets: number, inUse: boolean }} Running */
/**
 * @typedef {{ status: "ready" } | { status: "failed" }
 *   | { status: "busy", waitMs: number | null, running: Running }
 *   | { status: "confirm", running: Running }} OpenResult
 *   busy の waitMs は、接続中の人がいる間は null。
 */

/** @returns {Promise<number>} */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, LOCAL, () => {
      const { port } = /** @type {import("node:net").AddressInfo} */ (probe.address());
      probe.close(() => resolve(port));
    });
  });
}

/** @param {number} port @returns {Promise<boolean>} */
function canConnect(port) {
  return new Promise((resolve) => {
    const socket = connect(port, LOCAL);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Supervisor {
  /** @type {Map<string, Slot>} */
  #slots = new Map();
  /** 起動と入れ替えは1つずつ行う。同時に開かれても、二重に起動しない。 */
  #queue = Promise.resolve();
  #closing = false;
  #timer;

  /** @param {{ maxGames?: number, graceMs?: number, idleMs?: number, startTimeoutMs?: number }} [options]
   *   graceMs は、誰もいなくなってから別のゲームに替えられるまで。idleMs は自動で止めるまで（0 で止めない）。 */
  constructor({ maxGames = 1, graceMs = 180_000, idleMs = 1_800_000, startTimeoutMs = START_TIMEOUT_MS } = {}) {
    this.maxGames = maxGames;
    this.graceMs = graceMs;
    this.idleMs = idleMs;
    this.startTimeoutMs = startTimeoutMs;
    if (idleMs > 0) {
      this.#timer = setInterval(() => this.#stopIdle(), Math.min(idleMs, 30_000));
      this.#timer.unref();
    }
  }

  /** 中継できる状態なら返す。 @param {string} name */
  running(name) {
    const slot = this.#slots.get(name);
    return slot?.state === "running" ? slot : null;
  }

  /** @returns {Running[]} */
  list() {
    return [...this.#slots.values()].filter((slot) => slot.state !== "stopping").map((slot) => this.#describe(slot));
  }

  /**
   * ゲームを使える状態にする。遊んでいる人がいるゲームは止めない。
   * @param {Game} game
   * @param {string | null} [replace] 止めてよいと確かめたゲームの、起動ごとの id
   * @returns {Promise<OpenResult>}
   */
  open(game, replace = null) {
    return this.#enqueue(async () => {
      // 終了ボタンは順番を待たずに止めるので、止まりきるのを待ってから数える。
      await Promise.all([...this.#slots.values()].filter((slot) => slot.state === "stopping").map((slot) => slot.exited));
      if (this.#closing) return { status: "failed" };
      if (this.running(game.name)) return { status: "ready" };
      if (this.#slots.size >= this.maxGames) {
        const others = [...this.#slots.values()].sort((a, b) => a.lastSeen - b.lastSeen);
        const free = others.find((slot) => this.#waitMs(slot) === 0);
        if (!free) {
          const slot = others.find((other) => this.#waitMs(other) !== null) ?? others[0];
          return { status: "busy", waitMs: this.#waitMs(slot), running: this.#describe(slot) };
        }
        if (free.id !== replace) return { status: "confirm", running: this.#describe(free) };
        await this.#stop(free);
      }
      try {
        await this.#start(game);
        return { status: "ready" };
      } catch (error) {
        console.error(`[hub] ${game.name} を起動できませんでした:`, error);
        return { status: "failed" };
      }
    });
  }

  /** つながっている人がいても終了する。二重に頼まれても、同じ終わりを待つだけ。
   * @param {string} id 起動ごとの id。もう動いていなければ false */
  async end(id) {
    const slot = [...this.#slots.values()].find((other) => other.id === id);
    if (!slot) return false;
    await this.#stop(slot);
    return true;
  }

  /** 全部を止める。起動の途中でも待たない。 */
  async close() {
    this.#closing = true;
    clearInterval(this.#timer);
    await Promise.all([...this.#slots.values()].map((slot) => this.#stop(slot)));
  }

  /** @template T @param {() => Promise<T>} task @returns {Promise<T>} */
  #enqueue(task) {
    const result = this.#queue.then(task);
    this.#queue = result.then(() => {}, () => {});
    return result;
  }

  /** @param {Slot} slot @returns {Running} */
  #describe(slot) {
    const { id, game, sockets } = slot;
    return { id, name: game.name, title: game.title, sockets, inUse: this.#waitMs(slot) !== 0 };
  }

  /** 別のゲームに替えられるまでの時間。接続中の人がいれば null。 @param {Slot} slot */
  #waitMs(slot) {
    if (slot.sockets > 0 || slot.requests > 0) return null;
    return Math.max(0, slot.lastSeen + this.graceMs - Date.now());
  }

  /** @param {Game} game */
  async #start(game) {
    const port = await freePort();
    if (this.#closing) throw new Error("終了中です");
    /** @type {NodeJS.ProcessEnv} */
    const env = { ...process.env, NODE_ENV: "production", HOST: LOCAL, PORT: String(port), BASE_PATH: `/${game.name}` };
    // https はハブの手前で終わっている。
    delete env.SSL_KEY_FILE;
    delete env.SSL_CERT_FILE;
    const child = spawn(process.execPath, [game.server], { cwd: game.dir, env, stdio: ["ignore", "pipe", "inherit"] });
    // ゲームが知らせる内部ポートの URL は、ほかの端末から開けないので出さない。
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (!line.includes(`:${port}`)) console.log(`[${game.name}] ${line}`);
    });
    let gone = false;
    /** @type {Promise<void>} */
    const exited = new Promise((resolve) => {
      const done = () => { gone = true; resolve(); };
      child.once("exit", done);
      child.once("error", (error) => { console.error(`[hub] ${game.name}:`, error); done(); });
    });
    /** @type {Slot} */
    const slot = { id: randomUUID(), game, state: "starting", child, exited, port, sockets: 0, requests: 0, lastSeen: Date.now() };
    this.#slots.set(game.name, slot);
    void exited.then(() => {
      if (slot.state === "running") console.error(`[hub] ${game.name} が止まりました（${child.exitCode ?? child.signalCode}）`);
      this.#slots.delete(game.name);
    });

    const deadline = Date.now() + this.startTimeoutMs;
    while (slot.state === "starting" && !gone && !(await canConnect(port))) {
      if (Date.now() > deadline) {
        await this.#stop(slot);
        throw new Error("起動に時間がかかりすぎました");
      }
      await sleep(100);
    }
    if (gone || slot.state !== "starting") {
      await exited;
      throw new Error("起動の途中で終わりました");
    }
    slot.state = "running";
    slot.lastSeen = Date.now();
    console.log(`[hub] ${game.name} を起動しました`);
  }

  /** @param {Slot} slot */
  async #stop(slot) {
    if (slot.state === "stopping") return slot.exited;
    slot.state = "stopping";
    slot.child.kill("SIGTERM");
    const force = setTimeout(() => slot.child.kill("SIGKILL"), KILL_AFTER_MS);
    await slot.exited;
    clearTimeout(force);
    console.log(`[hub] ${slot.game.name} を止めました`);
  }

  #stopIdle() {
    void this.#enqueue(async () => {
      for (const slot of [...this.#slots.values()]) {
        const idle = slot.sockets === 0 && slot.requests === 0 && Date.now() - slot.lastSeen >= this.idleMs;
        if (idle && slot.state === "running") await this.#stop(slot);
      }
    });
  }
}
