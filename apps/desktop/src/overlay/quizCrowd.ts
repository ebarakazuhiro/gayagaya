import type { QuizChoice } from "@gayagaya/shared";
import type { QuizCrowdMember } from "../shared/types";

/** アプリのアイコンの人と同じ、4 色。番号で順に使う。 */
export const CROWD_TONES = ["#ede8df", "#ffcb3d", "#5fd6b0", "#ff6b5e"] as const;

export const toneOf = (key: number): string => CROWD_TONES[key % CROWD_TONES.length] as string;

/** 選択肢の順 (A から) に、その選択肢にいる人を番号の順で並べる。選択肢の数の外の人は入れない。 */
export const groupByChoice = (
  crowd: readonly QuizCrowdMember[],
  choiceCount: number,
): readonly (readonly QuizCrowdMember[])[] => {
  const letters: readonly string[] = ["A", "B", "C", "D"].slice(0, choiceCount);
  return letters.map((letter) =>
    crowd
      .filter((member) => member.choice === (letter as QuizChoice))
      .sort((a, b) => a.key - b.key),
  );
};

export const crowdCounts = (crowd: readonly QuizCrowdMember[], choiceCount: number): number[] =>
  groupByChoice(crowd, choiceCount).map((group) => group.length);

/** 人数が増えるほど小さくする。幅は札の幅に対する割合で、高さは幅の 1.55 倍 (頭と体の比)。 */
export const figureSizeFor = (
  cardWidth: number,
  total: number,
): Readonly<{ width: number; height: number }> => {
  const ratio = total > 300 ? 0.014 : total > 80 ? 0.021 : 0.027;
  const width = cardWidth * ratio;
  return { width, height: width * 1.55 };
};

type Rect = Readonly<{ x: number; y: number; w: number; h: number }>;
export type CrowdSlot = Readonly<{ x: number; y: number; row: number; z: number }>;

/** 列は 3 列まで。これより多い人は、横の間隔を詰めて収める。 */
const MAX_ROWS = 3;

/**
 * 枠の下側に、人を左から詰めて立たせる位置。多いほど列を重ね (最大 3 列。後ろの列は上へずれ、奥に描く)、横の間隔を詰める。
 * 位置は人の左上で、`rect` と同じ座標系。奇数の列は半歩ずらして、前の人の隙間に立つ。
 */
export const crowdSlots = ({
  rect,
  count,
  figure,
  leftPad,
}: Readonly<{
  rect: Rect;
  count: number;
  figure: Readonly<{ width: number; height: number }>;
  leftPad: number;
}>): readonly CrowdSlot[] => {
  const { width, height } = figure;
  // 右の余白は、右端の人 (1 人ぶんの幅) が枠からはみ出さない分。
  const area = {
    x: rect.x + leftPad,
    w: rect.w - leftPad - width,
    bottom: rect.y + rect.h - height * 0.08,
  };
  const perRowFit = Math.max(1, Math.floor(area.w / (width * 0.95)));
  const rows = Math.min(MAX_ROWS, Math.max(1, Math.ceil(count / perRowFit)));
  const perRow = Math.ceil(count / rows);
  const step = Math.min(width * 0.95, area.w / Math.max(perRow, 1));
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const y = area.bottom - height - row * height * 0.32;
    return {
      x: area.x + (row % 2 ? step / 2 : 0) + col * step,
      y,
      row,
      z: 10 - row + Math.round(y),
    };
  });
};

/** 立ち位置へ向かって 1 歩。遠いほど速く、近づくほどゆっくり。ほぼ着いたらぴったりの位置で止める。 */
export const stepToward = (
  at: Readonly<{ x: number; y: number }>,
  target: Readonly<{ x: number; y: number }>,
): Readonly<{ x: number; y: number; moving: boolean }> => {
  const dx = target.x - at.x;
  const dy = target.y - at.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1) return { x: target.x, y: target.y, moving: false };
  const speed = Math.min(dist, Math.max(2.2, dist * 0.07));
  return { x: at.x + (dx / dist) * speed, y: at.y + (dy / dist) * speed, moving: true };
};

/**
 * 1 人の今の姿勢 (持ち上がりと傾き)。歩くあいだは跳ねて傾き、正解の発表では大きく跳ね、待つあいだはゆっくり揺れる。
 * 動きを減らす設定では、どれも付けない。`seed` で人ごとに位相をずらし、全員が揃って動かないようにする。
 */
export const figurePose = ({
  now,
  seed,
  moving,
  cheer,
  height,
  reduced,
}: Readonly<{
  now: number;
  seed: number;
  moving: boolean;
  cheer: boolean;
  height: number;
  reduced: boolean;
}>): Readonly<{ lift: number; rotate: number }> => {
  if (reduced) return { lift: 0, rotate: 0 };
  const lift = moving
    ? Math.abs(Math.sin(now / 90 + seed)) * height * 0.18
    : cheer
      ? Math.abs(Math.sin(now / 160 + seed)) * height * 0.3
      : (Math.sin(now / 420 + seed) + 1) * height * 0.02;
  const rotate = moving ? Math.sin(now / 90 + seed) * 8 : Math.sin(now / 700 + seed) * 3;
  return { lift, rotate };
};

type LobbyLayout = Readonly<{
  /** 札の中の、「まだ答えていない」帯。 */
  strip: Rect;
  /** 帯の左にある文字の幅。人はその右に立つ。 */
  labelWidth: number;
  /** 文字と人の間の余白。 */
  gap: number;
  figure: Readonly<{ width: number; height: number }>;
}>;

export const lobbyArea = ({ strip, labelWidth, gap }: LobbyLayout): Rect => ({
  x: strip.x + labelWidth + gap,
  y: strip.y,
  w: strip.w - labelWidth - gap,
  h: strip.h,
});

/** まだ答えていない人の立ち位置。選択肢の枠と同じ詰め方で、文字の右に並ぶ。 */
export const lobbySlots = (
  layout: LobbyLayout & Readonly<{ count: number }>,
): readonly CrowdSlot[] =>
  crowdSlots({ rect: lobbyArea(layout), count: layout.count, figure: layout.figure, leftPad: 0 });
