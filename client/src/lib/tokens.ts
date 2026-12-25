// 復帰用トークンの保存。保存できない環境（一部のプライベートモード）でも遊べるように、失敗は無視する。

type TokenRole = 'host' | 'participant'
const key = (role: TokenRole, code: string) => `oogiri-live:${role}:${code}`

export function loadToken(role: TokenRole, code: string): string | null {
  try {
    return localStorage.getItem(key(role, code))
  } catch {
    return null
  }
}

export function saveToken(role: TokenRole, code: string, token: string): boolean {
  try {
    localStorage.setItem(key(role, code), token)
    return true
  } catch {
    return false
  }
}

export function removeToken(role: TokenRole, code: string) {
  try {
    localStorage.removeItem(key(role, code))
  } catch {
    // 消せなくても、次に使ったときにサーバーが拒否する
  }
}
