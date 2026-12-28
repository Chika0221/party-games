import { useState } from 'react'
import { Button } from '../../components/ui/button.tsx'
import { isLocalhost, joinUrl } from '../../lib/joinUrl.ts'
import { pageUrl } from '../../lib/routes.ts'

export function HostHeader({ code }: { code: string }) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null)
  const url = joinUrl(code)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied('done')
      setTimeout(() => setCopied(null), 2000)
    } catch {
      // http で開いているとコピーできないので、手で写せるように出す
      setCopied('failed')
    }
  }

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <h1 className="flex flex-wrap items-baseline gap-x-3 font-bold">
        司会 <span className="text-sm">部屋コード</span>
        <span className="font-mono text-3xl tracking-widest">{code}</span>
      </h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <a href={pageUrl(import.meta.env.BASE_URL, 'projector', code)} target="_blank" rel="noreferrer">
            大画面を開く（新しいタブ）
          </a>
        </Button>
        <Button variant="outline" onClick={copy}>
          {copied === 'done' ? 'コピーしました' : '参加用URLをコピー'}
        </Button>
      </div>
      {copied === 'failed' && <p className="w-full break-all">参加用URL: {url}</p>}
      {isLocalhost && (
        <p className="w-full rounded-lg bg-human px-4 py-2">
          localhost の QR コードはスマホから使えません。起動したときに出る「同じ Wi-Fi から」の URL で、部屋を作り直してください。
        </p>
      )}
    </header>
  )
}
