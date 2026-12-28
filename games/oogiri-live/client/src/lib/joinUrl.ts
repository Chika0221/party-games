import { pageUrl } from './routes.ts'

export const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

/** QR コードに入れる、参加者の画面の URL */
export const joinUrl = (code: string) => `${location.origin}${pageUrl(import.meta.env.BASE_URL, 'player', code)}`
