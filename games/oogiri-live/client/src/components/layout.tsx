import { useId, type ComponentProps, type ReactNode } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-8">{children}</main>
}

export function TextField({ label, ...props }: ComponentProps<typeof Input> & { label: string }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section role="status" className="flex flex-col gap-2">
      <h1 className="text-xl font-bold">{title}</h1>
      <div className="leading-relaxed">{children}</div>
    </section>
  )
}

export function HomeLink() {
  return (
    <Button variant="link" className="self-start px-0 underline" asChild>
      <a href={import.meta.env.BASE_URL}>トップへ戻る</a>
    </Button>
  )
}

/** つながるまで、または切れている間だけ出す知らせ */
export function ConnectionBanner({ online }: { online: boolean }) {
  if (online) return null
  return (
    <p role="status" className="fixed inset-x-0 top-0 z-40 bg-human px-4 py-2 text-center font-bold">
      サーバーにつないでいます…
    </p>
  )
}

/** 仕様 9.2 の案内 */
export function RoomLostNotice() {
  return (
    <Notice title="サーバーが再起動しました。ルームを作り直してください">
      参加者の方は、新しい QR コードが出たら読み取り直してください。長い間使われなかったルームも、自動で片付けられます。
    </Notice>
  )
}

/** 接続が終わった理由の案内。続けられるときは onRetry を呼ぶボタンを出す */
export function EndedPage({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  if (reason === 'replaced') {
    return (
      <Page>
        <Notice title="別の画面で開かれました">この画面での接続は終わりました。</Notice>
        <Button onClick={onRetry}>この画面で続ける</Button>
      </Page>
    )
  }
  return (
    <Page>
      {reason === 'room_not_found' ? (
        <RoomLostNotice />
      ) : reason === 'kicked' ? (
        <Notice title="ルームから退出しました">司会が退出の操作をしました。</Notice>
      ) : (
        <Notice title="ルームが終了しました">長い間使われなかったため、ルームを片付けました。</Notice>
      )}
      <HomeLink />
    </Page>
  )
}
