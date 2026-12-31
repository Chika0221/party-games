/**
 * 参加者と大画面が、司会者の次の部屋へ移る判断。ブラウザのことは知らない。
 * games/oogiri-live/client/src/lib/follow.ts と同じ決まりにする。
 */

/** @typedef {{ game: string, room: string }} Place */
/**
 * @typedef {object} Answer ハブの答え
 * @property {boolean} known ハブが、この部屋の集まりを覚えているか
 * @property {boolean} ended 部屋を作ったときのゲームが終わったか
 * @property {Place | null} next 同じ集まりの、いま開ける別の部屋
 */
/** @typedef {{ online: boolean, gone: boolean, moved: boolean }} Situation gone は部屋がなくなった、moved は司会者が同じゲームで部屋を作り直した */

export const ASK_MS = 4000;
/** 終わったゲームが起動し直され、元の部屋につながっている間。 */
export const SLOW_ASK_MS = 15_000;
/** 聞き続ける時間。無料プランのサーバーを、開いたままの画面が起こし続けないようにする。 */
export const GIVE_UP_MS = 60 * 60_000;

/** 移り先として使ってよい形か。ほかのサイトや、知らない場所へは移らない。 @param {any} place @returns {place is Place} */
export const isPlace = (place) =>
  typeof place?.game === "string" && /^[a-z][a-z0-9-]*$/.test(place.game) &&
  typeof place.room === "string" && /^[A-Z0-9]{4}$/.test(place.room);

/**
 * 一時的に通信が切れただけなら、ゲームは終わっていないので移らない。
 * @param {Situation} situation @param {Answer} answer
 * @returns {{ go: Place | null, waiting: boolean, askAfter: number | null }} waiting は「準備しています」と出すか。askAfter が null なら、もう聞かない
 */
export function decide({ online, gone, moved }, answer) {
  if (!answer.known) return { go: null, waiting: false, askAfter: null };
  const over = gone || moved || answer.ended;
  if (over && isPlace(answer.next)) return { go: answer.next, waiting: false, askAfter: null };
  if (!online || gone) return { go: null, waiting: over, askAfter: ASK_MS };
  return { go: null, waiting: false, askAfter: over ? SLOW_ASK_MS : null };
}

/**
 * 部屋がなくなったか、通信が切れたときだけ、ハブに次の部屋を聞く。
 * @param {object} options
 * @param {() => Promise<Answer>} options.ask
 * @param {(place: Place) => void} options.go
 * @param {(waiting: boolean) => void} options.onWaiting
 * @param {() => boolean} options.isHidden 画面が裏にある間は聞かない
 */
export function createFollower({ ask, go, onWaiting, isHidden }) {
  const situation = { online: true, gone: false, moved: false };
  let active = false;
  let asking = false;
  let again = false;
  let stopped = false;
  let until = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  function rest() {
    active = false;
    onWaiting(false);
  }

  async function tick() {
    clearTimeout(timer);
    if (stopped || !active || isHidden()) return;
    if (Date.now() >= until) return rest();
    if (asking) {
      again = true;
      return;
    }
    asking = true;
    const answer = await ask().catch(() => null);
    asking = false;
    if (stopped) return;
    if (again) {
      // 聞いている間に様子が変わったので、古い答えは使わない。
      again = false;
      return tick();
    }
    const { go: place, waiting, askAfter } = answer
      ? decide(situation, answer)
      : { go: null, waiting: null, askAfter: ASK_MS };
    if (place) {
      stopped = true;
      return go(place);
    }
    if (askAfter === null) return rest();
    if (waiting !== null) onWaiting(waiting);
    timer = setTimeout(tick, askAfter);
  }

  /** @param {Partial<Situation>} change */
  function update(change) {
    Object.assign(situation, change);
    if (!active) until = Date.now() + GIVE_UP_MS;
    active = true;
    void tick();
  }

  return {
    offline() {
      if (situation.online) update({ online: false });
    },
    /** 切れたあとでつながったとき。初めてつながったときは、何もしない。 */
    online() {
      if (!situation.online) update({ online: true });
    },
    gone() {
      if (!situation.gone) update({ gone: true });
    },
    moved: () => update({ moved: true }),
    /** 画面が表に戻った。 */
    wake() {
      if (!active) return;
      until = Date.now() + GIVE_UP_MS;
      void tick();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      onWaiting(false);
    },
  };
}
