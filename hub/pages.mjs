/** ハブが自分で返すページ。ゲームの画面とは別で、どれも1枚の HTML で終わる。 */

/** @typedef {import("./games.mjs").Game} Game */
/** @typedef {import("./supervisor.mjs").Running} Running */

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** @param {string} text */
const h = (text) => text.replace(/[&<>"']/g, (char) => ESCAPES[/** @type {keyof typeof ESCAPES} */ (char)]);

const STYLE = `
:root { --ink: #20242b; --soft: #59616e; --floor: #e9ecf0; --live: #1c7a46; --stop: #a3150c; color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--floor); color: var(--ink); line-height: 1.7; overflow-wrap: anywhere; -webkit-text-size-adjust: 100%;
  font-family: "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans CJK JP", "Yu Gothic", Meiryo, sans-serif; }
main { max-width: 46rem; margin: 0 auto; padding: 2rem 1.25rem 3rem; }
h1 { margin: 0; font-size: 1.75rem; line-height: 1.35; }
h2 { margin: 0; font-size: 1.3rem; line-height: 1.4; }
p { margin: 0.4rem 0 0; }
ul { list-style: none; margin: 1.5rem 0 0; padding: 0; }
.game { padding: 1.25rem 0; border-top: 2px solid var(--ink); }
.meta, .note { color: var(--soft); font-size: 0.9rem; }
.live { color: var(--live); font-weight: 700; }
.links { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 0.9rem; }
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0.4em 1.1em; border: 2px solid var(--ink);
  border-radius: 6px; background: #fff; color: var(--ink); font: inherit; font-weight: 700; text-decoration: none; cursor: pointer; }
.btn:disabled { opacity: 0.45; cursor: default; }
.main { background: var(--ink); color: #fff; }
.stop { border-color: var(--stop); color: var(--stop); }
.stop.main { background: var(--stop); color: #fff; }
.end { margin-top: 0.9rem; }
.ask { padding: 1rem; border: 2px solid var(--stop); border-radius: 6px; background: #fff; }
.btn:focus-visible, a:focus-visible, .ask:focus-visible { outline: 4px solid var(--live); outline-offset: 2px; }
a { color: inherit; }
[hidden] { display: none !important; }
@media (min-width: 40rem) {
  .game { display: grid; grid-template-columns: 1fr auto; column-gap: 2rem; align-items: start; }
  .game > .links { flex-direction: column; margin-top: 0; min-width: 13rem; }
}
`;

/**
 * 「今のゲームを終了する」。押してから、対象と接続数を見せて確かめる。
 * box は空の要素、target は確かめる相手（起動ごとの id を含む）、done は終わった後にすること。
 */
const END_SCRIPT = `
function setupEnd(box, target, done) {
  const start = document.createElement("button"), ask = document.createElement("div"), message = document.createElement("p");
  const links = document.createElement("div"), yes = document.createElement("button"), no = document.createElement("button");
  start.type = yes.type = no.type = "button";
  start.className = "btn stop"; yes.className = "btn stop main"; no.className = "btn";
  start.textContent = "「" + target.title + "」を終了する"; yes.textContent = "終了する"; no.textContent = "やめる";
  ask.className = "ask"; ask.hidden = true; ask.tabIndex = -1; ask.setAttribute("role", "group"); links.className = "links";
  message.setAttribute("role", "status");
  links.append(no, yes); ask.append(message, links); box.replaceChildren(start, ask);
  function reset(text) {
    message.textContent = text; yes.hidden = true; no.textContent = "読み込み直す"; no.disabled = false;
    no.onclick = () => location.reload();
  }
  start.onclick = async () => {
    start.disabled = true;
    try {
      const running = await (await fetch("/_hub/running", { cache: "no-store" })).json();
      const now = running.find((game) => game.id === target.id);
      if (now) message.textContent = "「" + now.title + "」を終了します。いま" + now.sockets + "台がつながっています。参加者の画面も切れ、部屋と得点は消えます。";
      else reset("「" + target.title + "」は、もう終わっているか、始め直されています。");
    } catch { reset("通信できませんでした。"); }
    start.hidden = true; ask.hidden = false; ask.focus();
  };
  no.onclick = () => { ask.hidden = true; start.hidden = start.disabled = false; start.focus(); };
  yes.onclick = async () => {
    yes.disabled = no.disabled = true;
    message.textContent = "終了しています。";
    try {
      const { status } = await (await fetch("/_hub/end?" + new URLSearchParams({ id: target.id }), { method: "POST" })).json();
      if (status === "ended" || status === "gone") return done();
    } catch {}
    reset("終了できたか確かめられませんでした。");
  };
}
`;

/** @param {string} title @param {string} body */
const page = (title, body) => `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<link rel="icon" href="data:,">
<title>${h(title)}</title>
<style>${STYLE}</style>
</head>
<body><main>
${body}
</main></body>
</html>
`;

/** @param {Game[]} games @param {Running[]} running */
export function listPage(games, running) {
  // 動いているゲームは、終了ボタンを探さなくて済むように先頭に出す。
  const isLive = (/** @type {Game} */ game) => running.some(({ name }) => name === game.name);
  const items = [...games].sort((x, y) => Number(isLive(y)) - Number(isLive(x))).map((game) => {
    const live = running.find(({ name }) => name === game.name);
    // #open は、一覧から来た印。起動のページが見て、すぐに起動を頼む。
    const links = game.links.map(({ label, path }, index) =>
      `<a class="btn${index === 0 ? " main" : ""}" href="/${game.name}${path === "/" ? "" : h(path)}#open">${h(label)}</a>`);
    return `<li class="game"><div>
<h2>${h(game.title)}</h2>
${live ? `<p class="live">${live.sockets > 0 ? `いま遊んでいます（${live.sockets}台が接続中）` : "動いています"}</p>` : ""}
<p>${h(game.description)}</p>
<p class="meta">${h(game.people)}</p>
${game.note ? `<p class="note">${h(game.note)}</p>` : ""}
${live ? `<div class="end" data-id="${h(live.id)}" data-title="${h(live.title)}"></div>` : ""}
</div><div class="links">${links.join("")}</div></li>`;
  });
  return page("みんなで遊ぶゲーム", `<h1>みんなで遊ぶゲーム</h1>
<p>司会者はここから始めます。参加者は、大画面のQRコードか、司会者から聞いたURLで入ってください。</p>
<ul>
${items.join("\n")}
</ul>
<script>${END_SCRIPT}
for (const box of document.querySelectorAll(".end")) setupEnd(box, box.dataset, () => location.reload());
</script>`);
}

/** @param {string} title @param {string} text */
export function messagePage(title, text) {
  return page(title, `<h1>${h(title)}</h1>\n<p>${h(text)}</p>\n<p><a href="/">ゲームの一覧へ</a></p>`);
}

/** 次の部屋を聞き続ける時間。無料プランのサーバーを、開いたままの画面が起こし続けないようにする。 */
const FOLLOW_MS = 60 * 60_000;

/** 動いていないゲームのページ。起動を頼み、動いたら読み込み直す。 @param {Game} game */
export function gamePage(game) {
  return page(game.title, `<h1>${h(game.title)}</h1>
<p id="text" role="status"></p>
<p id="action" hidden><button class="btn main" type="button" id="button"></button></p>
<div class="end" id="end" hidden></div>
<noscript><p>このゲームには JavaScript が必要です。</p></noscript>
<p><a href="/">ゲームの一覧へ</a></p>
<script>${END_SCRIPT}
const $ = (id) => document.getElementById(id);
let replace = "";
function show(message, label) {
  $("text").textContent = message;
  $("button").textContent = label;
  $("action").hidden = false;
}
async function open() {
  $("action").hidden = $("end").hidden = true;
  $("text").textContent = "準備しています。1分ほどかかることがあります。";
  let result;
  try {
    const query = new URLSearchParams({ game: ${JSON.stringify(game.name)}, replace });
    result = await (await fetch("/_hub/open?" + query, { method: "POST" })).json();
  } catch {
    return show("通信できませんでした。", "もう一度試す");
  }
  replace = "";
  const { status, waitMs, running } = result;
  if (status === "ready") return location.reload();
  if (status === "busy") {
    show(waitMs === null
      ? "いま「" + running.title + "」で遊んでいます。終わって全員が画面を閉じると開けます。"
      : "さきほどまで「" + running.title + "」を使っていた人が戻れるように、あと" + Math.ceil(waitMs / 60000) + "分ほど待っています。", "もう一度試す");
    setupEnd($("end"), running, open);
    $("end").hidden = false;
    return;
  }
  if (status === "confirm") {
    replace = running.id;
    return show("「" + running.title + "」が動いたままですが、つながっている人はいません。止めると、部屋と得点は消えます。", "「" + running.title + "」を止めて開く");
  }
  show("ゲームを起動できませんでした。", "もう一度試す");
}
$("button").addEventListener("click", open);
if (location.hash === "#open") {
  history.replaceState(null, "", location.pathname + location.search);
  open();
} else {
  show("このゲームは、いま動いていません。遊んでいた場合は、司会者が終了したか、しばらく使われずに止まりました。", "ゲームを起動する");
  followParty();
}
// 参加者と大画面がゲームの終わったあとに読み込み直しても、次の部屋へ移れるようにする。
function followParty() {
  const screen = location.pathname.split("/")[2];
  const room = new URLSearchParams(location.search).get("room");
  if (!room || !["player", "projector"].includes(screen)) return;
  let until = Date.now() + ${FOLLOW_MS};
  let timer;
  async function ask() {
    clearTimeout(timer);
    if (document.hidden || Date.now() > until) return;
    try {
      const query = new URLSearchParams({ game: ${JSON.stringify(game.name)}, room: room.normalize("NFKC").replace(/\\s/g, "").toUpperCase() });
      const answer = await (await fetch("/_hub/next?" + query, { cache: "no-store" })).json();
      if (!answer.known) return;
      if (answer.next) return location.replace("/" + answer.next.game + "/" + screen + "?room=" + answer.next.room);
      if (answer.running) return location.reload();
      $("text").textContent = "司会者が次のゲームを準備しています。この画面のままお待ちください。";
      $("action").hidden = true;
    } catch {}
    timer = setTimeout(ask, 5000);
  }
  document.addEventListener("visibilitychange", () => {
    until = Date.now() + ${FOLLOW_MS};
    ask();
  });
  ask();
}
</script>`);
}
