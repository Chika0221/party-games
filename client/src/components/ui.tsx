import type { ComponentProps, InputHTMLAttributes, ReactNode } from 'react'

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-8">{children}</main>
}

const buttonStyles = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800',
  secondary: 'border border-stone-400 bg-white hover:bg-stone-100',
  danger: 'bg-red-700 text-white hover:bg-red-800',
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof buttonStyles }) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg px-4 py-2 font-bold disabled:opacity-50 ${buttonStyles[variant]} ${className}`}
      {...props}
    />
  )
}

export function TextField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex flex-col gap-1 font-bold">
      {label}
      {/* 16px 未満だと iPhone が入力時に画面を拡大するので、text-lg にしている */}
      <input
        className="min-h-12 w-full rounded-lg border border-stone-400 bg-white px-3 text-lg font-normal"
        {...props}
      />
    </label>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="font-bold text-red-700">
      {children}
    </p>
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
    <a href="/" className="flex min-h-11 items-center self-start font-bold text-teal-800 underline">
      トップへ戻る
    </a>
  )
}

/** つながるまで、または切れている間だけ出す知らせ */
export function ConnectionBanner({ online }: { online: boolean }) {
  if (online) return null
  return (
    <p role="status" className="fixed inset-x-0 top-0 z-10 bg-amber-200 px-4 py-2 text-center font-bold">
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
