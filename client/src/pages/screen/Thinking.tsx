import { units } from './fitText.ts'

export function Thinking({ text }: { text: string }) {
  return (
    <p role="status" className="animate-pulse text-muted-foreground motion-reduce:animate-none" style={{ fontSize: units(3.4) }}>
      {text}
    </p>
  )
}
