/** template/ を複製して新しいゲームを作る。使い方: npm run new -- <名前> */
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const TEMPLATE_NAME = "game-template";
const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const NAME_MAX = 40;
/** 複製しないもの。生成物と、手元だけの秘密。 */
const SKIP = /^(node_modules|\.next|\.next-hub|coverage|next-env\.d\.ts|\.env.*|.*\.(tsbuildinfo|pem))$/;

const root = join(import.meta.dirname, "..");
const template = join(root, "template");

function stop(message) {
  console.error(message);
  process.exit(1);
}

const [name, ...rest] = process.argv.slice(2);
if (!name || rest.length > 0) stop("使い方: npm run new -- <名前>");
if (!NAME_PATTERN.test(name) || name.length > NAME_MAX) {
  stop(`名前は、英小文字で始まる英小文字・数字・ハイフンの${NAME_MAX}文字までにしてください: ${name}`);
}
const target = join(root, "games", name);
if (existsSync(target)) stop(`games/${name} はもうあります`);
// 外部パッケージと同じ名前だと、npm がそのパッケージの代わりにゲームを読み込んでしまう。
const { packages } = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
if (name === "party-games" || Object.keys(packages).some((path) => path.endsWith(`node_modules/${name}`))) {
  stop(`${name} は使用中のパッケージと同じ名前なので使えません`);
}

cpSync(template, target, { recursive: true, filter: (source) => !SKIP.test(basename(source)) });

for (const entry of readdirSync(target, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.(json|md|mjs|ts|tsx)$/.test(entry.name)) continue;
  const file = join(entry.parentPath, entry.name);
  const before = readFileSync(file, "utf8");
  const after = before.replaceAll(TEMPLATE_NAME, name);
  if (after !== before) writeFileSync(file, after);
}

// template/ と games/<名前>/ では、リポジトリの根元までの深さが違う。
const config = join(target, "next.config.ts");
const source = readFileSync(config, "utf8");
const moved = source.replace('import.meta.dirname, "..")', 'import.meta.dirname, "../..")');
if (moved === source) stop("next.config.ts の turbopack.root を書き換えられませんでした。手で直してください");
writeFileSync(config, moved);

console.log(`games/${name} を作りました。次にすること:
  npm install
  npm run dev -w ${name}
  games/${name}/docs/specification.md に仕様を書き、shared/constants.mjs の GAME_TITLE を変える`);
