/** ハブのテストで使う、とても小さなゲーム。フォルダ名の代わりに BASE_PATH で動き方を変える。 */
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";

const { BASE_PATH, HOST, PORT, HUB_TEST_LOG } = process.env;
const log = (event) => appendFileSync(HUB_TEST_LOG, `${BASE_PATH} ${event}\n`);
log("start");
if (BASE_PATH === "/broken") process.exit(3);

const server = createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path === `${BASE_PATH}/crash`) process.exit(1);
  if (path === `${BASE_PATH}/upload`) {
    let size = 0;
    req.on("data", (chunk) => { size += chunk.length; });
    req.on("end", () => res.end(String(size)));
    return;
  }
  res.setHeader("Set-Cookie", ["a=1", "b=2"]);
  res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers }));
});
// WebSocket の代わりに、受け取ったものをそのまま返す。
server.on("upgrade", (req, socket) => {
  if (req.url.endsWith("/refuse")) return socket.end("HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n");
  socket.on("error", () => {});
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: echo\r\nConnection: Upgrade\r\n\r\nhello");
  socket.pipe(socket);
});
process.on("SIGTERM", () => {
  // 保存に少しかかるゲームのまねをする。
  setTimeout(() => { log("saved"); process.exit(0); }, 200);
});
setTimeout(() => server.listen(PORT, HOST), BASE_PATH === "/slow" ? 1500 : 0);
