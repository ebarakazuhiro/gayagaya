import { describe, expect, it } from "vitest";
import {
  dropIndex,
  lastAskedIndex,
  moveQuiz,
  nextUpQuiz,
  removeQuiz,
  upsertQuiz,
} from "./quizList";
import type { PreparedQuiz } from "./types";

const quiz = (id: string, question = `問題 ${id}`): PreparedQuiz => ({
  id,
  question,
  choices: ["1", "2", "3", "4"],
  correct: "A",
});
const ids = (list: readonly PreparedQuiz[]): string[] => list.map((q) => q.id);
const abc = [quiz("a"), quiz("b"), quiz("c")];

describe("用意した問題の一覧", () => {
  describe("upsertQuiz", () => {
    it("知らない ID は末尾に足す", () => {
      expect(ids(upsertQuiz(abc, quiz("d")))).toEqual(["a", "b", "c", "d"]);
    });

    it("知っている ID は、並び順を変えずに中身だけ置き換える", () => {
      const next = upsertQuiz(abc, quiz("b", "直した"));
      expect(ids(next)).toEqual(["a", "b", "c"]);
      expect(next[1]?.question).toBe("直した");
    });

    it("元の配列は変えない", () => {
      const before = [...abc];
      upsertQuiz(abc, quiz("d"));
      expect(abc).toEqual(before);
    });
  });

  describe("removeQuiz", () => {
    it("指した問題だけを外す", () => {
      expect(ids(removeQuiz(abc, "b"))).toEqual(["a", "c"]);
    });

    it("無い ID なら、同じ配列を返す", () => {
      expect(removeQuiz(abc, "zzz")).toBe(abc);
    });
  });

  describe("moveQuiz", () => {
    it("動かしたあとの位置を指定して並べ替える", () => {
      expect(ids(moveQuiz(abc, "a", 2))).toEqual(["b", "c", "a"]);
      expect(ids(moveQuiz(abc, "c", 0))).toEqual(["c", "a", "b"]);
      expect(ids(moveQuiz(abc, "b", 0))).toEqual(["b", "a", "c"]);
      expect(ids(moveQuiz(abc, "b", 2))).toEqual(["a", "c", "b"]);
    });

    it("範囲の外は端に丸める", () => {
      expect(ids(moveQuiz(abc, "b", -5))).toEqual(["b", "a", "c"]);
      expect(ids(moveQuiz(abc, "b", 99))).toEqual(["a", "c", "b"]);
    });

    it("動かないとき (同じ位置、無い ID) は同じ配列を返す", () => {
      expect(moveQuiz(abc, "b", 1)).toBe(abc);
      expect(moveQuiz(abc, "zzz", 0)).toBe(abc);
    });

    it("元の配列は変えない", () => {
      moveQuiz(abc, "a", 2);
      expect(ids(abc)).toEqual(["a", "b", "c"]);
    });
  });

  describe("nextUpQuiz", () => {
    it("まだ出していない最初の問題を選ぶ", () => {
      expect(nextUpQuiz(abc, [])?.id).toBe("a");
      expect(nextUpQuiz(abc, ["a"])?.id).toBe("b");
    });

    it("出した順ではなく、一覧の順で選ぶ", () => {
      expect(nextUpQuiz(abc, ["b"])?.id).toBe("a");
      expect(nextUpQuiz(abc, ["c", "a"])?.id).toBe("b");
    });

    it("全部出していたら undefined", () => {
      expect(nextUpQuiz(abc, ["c", "b", "a"])).toBeUndefined();
      expect(nextUpQuiz([], [])).toBeUndefined();
    });
  });

  describe("lastAskedIndex", () => {
    it("最後に出した問題の、一覧での位置。いま出している問題を指す", () => {
      expect(lastAskedIndex(abc, ["a", "c"])).toBe(2);
      expect(lastAskedIndex(abc, ["c", "a"])).toBe(0);
    });

    it("何も出していない、または一覧に無いときは -1", () => {
      expect(lastAskedIndex(abc, [])).toBe(-1);
      expect(lastAskedIndex(abc, ["zzz"])).toBe(-1);
    });
  });

  describe("dropIndex", () => {
    it("行の上半分に落とせばその行の前、下半分なら後ろに入る (動かしたあとの位置)", () => {
      expect(dropIndex(abc, "a", "c", false)).toBe(1);
      expect(dropIndex(abc, "a", "c", true)).toBe(2);
      expect(dropIndex(abc, "c", "a", false)).toBe(0);
      expect(dropIndex(abc, "c", "a", true)).toBe(1);
    });

    it("自分の隣の境目に落としても、位置は変わらない", () => {
      expect(dropIndex(abc, "b", "a", true)).toBe(1);
      expect(dropIndex(abc, "b", "c", false)).toBe(1);
    });

    it("知らない ID なら null", () => {
      expect(dropIndex(abc, "zzz", "a", false)).toBeNull();
      expect(dropIndex(abc, "a", "zzz", false)).toBeNull();
    });
  });
});
