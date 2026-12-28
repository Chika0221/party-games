import clsx from "clsx";

/** 回答の中身。手書きなら画像、テキストならそのまま出す */
export function AnswerContent({
  answer,
  drawing,
  className,
  imageClassName,
  style,
}: {
  answer: string;
  drawing: string | null;
  /** テキスト回答に付けるクラス */
  className?: string;
  /** 手書き回答の画像に付けるクラス。大きさはここで決める */
  imageClassName?: string;
  style?: React.CSSProperties;
}) {
  if (drawing) {
    return (
      // サーバーが配る画像と data URL なので、next/image の最適化は通さない
      // eslint-disable-next-line @next/next/no-img-element
      <img src={drawing} alt="手書きの回答" className={clsx("object-contain", imageClassName)} />
    );
  }
  return (
    <span className={className} style={style}>
      {answer}
    </span>
  );
}
