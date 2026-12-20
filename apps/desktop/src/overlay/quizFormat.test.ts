import { describe, expect, it } from "vitest";
import { countdownLabel } from "./quizFormat";

const TIMES_UP = "Time's up!";

describe("クイズの表示用の文字", () => {
  it("残り時間は切り上げた秒数で、過ぎたら終わりの文にする", () => {
    expect(countdownLabel(20_000, 0, TIMES_UP)).toBe("20");
    expect(countdownLabel(20_000, 19_001, TIMES_UP)).toBe("1");
    expect(countdownLabel(20_000, 20_000, TIMES_UP)).toBe(TIMES_UP);
    expect(countdownLabel(20_000, 30_000, TIMES_UP)).toBe(TIMES_UP);
  });
});
