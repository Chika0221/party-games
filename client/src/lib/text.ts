/** 書いた人の名前。退出した人は null で届く */
export const authorText = (author: string | null | undefined) => (author ? `${author} さん` : '退出した参加者')
