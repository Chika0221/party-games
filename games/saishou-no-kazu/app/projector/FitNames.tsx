import { useLayoutEffect, useRef } from "react";

type Name = { key: string; name: string; done?: boolean };

/** 箱に収まる、いちばん大きい文字で名前を並べる。max と min は画面の幅に対する割合（vw）。 */
export function FitNames({ names, max, min = 0.9, className = "" }: { names: Name[]; max: number; min?: number; className?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const list = ref.current!;
    const fit = () => {
      let size = max;
      const set = () => { list.style.fontSize = `${size}vw`; };
      set();
      while (size > min && (list.scrollHeight > list.clientHeight + 1 || list.scrollWidth > list.clientWidth + 1)) {
        size *= 0.95;
        set();
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    return () => observer.disconnect();
  }, [names, max, min]);
  return (
    <ul ref={ref} className={`names ${className}`}>
      {names.map(({ key, name, done }) => <li key={key} data-done={done}>{name}</li>)}
    </ul>
  );
}
