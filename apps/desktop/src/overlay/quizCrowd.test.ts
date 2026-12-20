import type { QuizChoice } from "@gayagaya/shared";
import { describe, expect, it } from "vitest";
import {
  CROWD_TONES,
  crowdCounts,
  crowdSlots,
  figureSizeFor,
  groupByChoice,
  lobbyArea,
  lobbySlots,
  stepToward,
  toneOf,
} from "./quizCrowd";

const member = (key: number, choice: QuizChoice) => ({ key, choice });

describe("観客の色", () => {
  it("同じ番号はいつも同じ色で、番号が進むと 4 色を順に使う", () => {
    expect(toneOf(0)).toBe(toneOf(4));
    expect(new Set([0, 1, 2, 3].map(toneOf)).size).toBe(CROWD_TONES.length);
  });
});

describe("選択肢ごとの観客", () => {
  const crowd = [member(2, "B"), member(0, "A"), member(1, "B"), member(3, "D")];

  it("人数は、選択肢の数の分だけ数える。誰もいない選択肢は 0", () => {
    expect(crowdCounts(crowd, 3)).toEqual([1, 2, 0]);
  });

  it("選択肢の数の外の選択肢の人は、どの枠にも入れない", () => {
    expect(groupByChoice(crowd, 3).flat()).toHaveLength(3);
  });

  it("枠の中は番号の順に並べる (選び直した人が入っても、ほかの人の並びを入れ替えない)", () => {
    expect(groupByChoice(crowd, 4).map((group) => group.map((m) => m.key))).toEqual([
      [0],
      [1, 2],
      [],
      [3],
    ]);
  });
});

describe("観客の大きさ", () => {
  it("人が増えるほど小さくなり、高さは幅に比例する", () => {
    const few = figureSizeFor(1000, 10);
    const many = figureSizeFor(1000, 150);
    const crowded = figureSizeFor(1000, 600);
    expect(many.width).toBeLessThan(few.width);
    expect(crowded.width).toBeLessThan(many.width);
    expect(few.height / few.width).toBeCloseTo(many.height / many.width);
  });
});

describe("枠の中の立ち位置", () => {
  const rect = { x: 100, y: 50, w: 600, h: 200 };
  const figure = { width: 30, height: 46 };
  const slots = (count: number) => crowdSlots({ rect, count, figure, leftPad: 10 });

  it("人数と同じだけの立ち位置を返し、誰もいなければ空", () => {
    expect(slots(0)).toEqual([]);
    expect(slots(7)).toHaveLength(7);
  });

  it("少ないうちは 1 列で、枠の下に、左から詰めて立つ", () => {
    const row = slots(5);
    expect(new Set(row.map((s) => s.y)).size).toBe(1);
    expect(row[0]?.y).toBeLessThanOrEqual(rect.y + rect.h - figure.height);
    expect(row[0]?.x).toBeGreaterThanOrEqual(rect.x + 10);
    expect(row.map((s) => s.x)).toEqual([...row.map((s) => s.x)].sort((a, b) => a - b));
  });

  it("全員が枠の幅の中に収まる (人数が多くても、枠の外へはみ出さない)", () => {
    for (const count of [3, 30, 150, 600]) {
      for (const slot of slots(count)) {
        expect(slot.x).toBeGreaterThanOrEqual(rect.x);
        expect(slot.x + figure.width).toBeLessThanOrEqual(rect.x + rect.w);
      }
    }
  });

  it("列は 3 列までで、多いほど後ろの列は上に立ち、手前の人より奥に描く", () => {
    const crowd = slots(150);
    expect(Math.max(...crowd.map((s) => s.row))).toBe(2);
    const front = crowd.find((s) => s.row === 0);
    const back = crowd.find((s) => s.row === 2);
    expect(back!.y).toBeLessThan(front!.y);
    expect(back!.z).toBeLessThan(front!.z);
  });

  it("間隔は人数に応じて詰め、同じ列の 2 人が離れすぎない", () => {
    const sparse = slots(4);
    const dense = slots(40);
    expect(sparse[1]!.x - sparse[0]!.x).toBeLessThanOrEqual(figure.width);
    expect(dense[1]!.x - dense[0]!.x).toBeLessThan(sparse[1]!.x - sparse[0]!.x + 0.001);
  });
});

describe("立ち位置への歩み", () => {
  it("遠いほど 1 歩が大きく、行き過ぎない", () => {
    const far = stepToward({ x: 0, y: 0 }, { x: 1000, y: 0 });
    const near = stepToward({ x: 0, y: 0 }, { x: 10, y: 0 });
    expect(far.x).toBeGreaterThan(near.x);
    expect(near.x).toBeLessThanOrEqual(10);
    expect(far.moving).toBe(true);
  });

  it("ほぼ着いたら、ぴったりの位置で止まる", () => {
    expect(stepToward({ x: 9.5, y: 4.5 }, { x: 10, y: 4.5 })).toEqual({
      x: 10,
      y: 4.5,
      moving: false,
    });
  });

  it("繰り返せば必ず着く", () => {
    let at = { x: 0, y: 0, moving: true };
    for (let i = 0; i < 2000 && at.moving; i += 1) at = stepToward(at, { x: 300, y: -80 });
    expect(at).toEqual({ x: 300, y: -80, moving: false });
  });
});

describe("まだ答えていない人の帯", () => {
  const strip = { x: 100, y: 500, w: 800, h: 90 };
  const figure = { width: 30, height: 46 };
  const layout = { strip, labelWidth: 200, gap: 20, figure };

  it("人が立つ場所は、帯のうち文字の右側", () => {
    expect(lobbyArea(layout)).toEqual({ x: 320, y: 500, w: 580, h: 90 });
  });

  it("人数と同じだけ並び、全員が文字の右で、帯の中に収まる", () => {
    expect(lobbySlots({ ...layout, count: 0 })).toEqual([]);
    for (const count of [1, 12, 150, 600]) {
      const slots = lobbySlots({ ...layout, count });
      expect(slots).toHaveLength(count);
      for (const slot of slots) {
        expect(slot.x).toBeGreaterThanOrEqual(320);
        expect(slot.x + figure.width).toBeLessThanOrEqual(strip.x + strip.w);
        expect(slot.y).toBeGreaterThanOrEqual(strip.y - figure.height);
      }
    }
  });

  it("先頭の立ち位置は人数によらず同じ。答えた人はそこから歩き出す", () => {
    const first = lobbySlots({ ...layout, count: 1 })[0];
    expect(lobbySlots({ ...layout, count: 40 })[0]).toEqual(first);
  });
});
