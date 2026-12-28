import { normalizeRoomCode } from '../../shared/rules.ts'
import { HomeLink, Notice, Page } from './components/layout.tsx'
import { HostPage } from './pages/HostPage.tsx'
import { ParticipantPage } from './pages/ParticipantPage.tsx'
import { ScreenPage } from './pages/ScreenPage.tsx'
import { TopPage } from './pages/TopPage.tsx'

// 画面の切り替えはページの読み込みで行うので、URL は最初に1回だけ見ればよい
export function App() {
  const [, page, rawCode] = location.pathname.slice(import.meta.env.BASE_URL.length - 1).split('/')
  if (!page || (page === 'room' && !rawCode)) return <TopPage />

  const code = normalizeRoomCode(rawCode)
  if (code && page === 'room') return <ParticipantPage code={code} />
  if (code && page === 'host') return <HostPage code={code} />
  if (code && page === 'screen') return <ScreenPage code={code} />
  return (
    <Page>
      <Notice title="ページが見つかりません">URL かルームコードが正しいか確かめてください。</Notice>
      <HomeLink />
    </Page>
  )
}
