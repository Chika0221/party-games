import { HomeLink, Notice, Page } from './components/layout.tsx'
import { RoomGate } from './components/RoomGate.tsx'
import { parseRoute } from './lib/routes.ts'
import { HostPage } from './pages/HostPage.tsx'
import { ParticipantPage } from './pages/ParticipantPage.tsx'
import { ScreenPage } from './pages/ScreenPage.tsx'
import { TopPage } from './pages/TopPage.tsx'

const PAGES = { admin: HostPage, projector: ScreenPage, player: ParticipantPage }

// 画面の切り替えはページの読み込みで行うので、URL は最初に1回だけ見ればよい
export function App() {
  const route = parseRoute(import.meta.env.BASE_URL, location)
  if (route === 'top') return <TopPage />
  if (!route) {
    return (
      <Page>
        <Notice title="ページが見つかりません">URL が正しいか確かめてください。</Notice>
        <HomeLink />
      </Page>
    )
  }
  if (!route.code) return <RoomGate page={route.page} code={route.given} />
  const RoomPage = PAGES[route.page]
  return <RoomPage code={route.code} />
}
