import { parseRuby } from "@/shared/ruby.mjs";

/** `{漢字|かんじ}` をふりがな付きで表示する。横並びの箱の中でも文が分かれないよう、1つの要素で返す。 */
export function Ruby({ text }: { text: string }) {
  return (
    <span>
      {parseRuby(text).map((part, index) =>
        part.ruby ? (
          <ruby key={index}>
            {part.text}
            <rp>（</rp>
            <rt>{part.ruby}</rt>
            <rp>）</rp>
          </ruby>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}
