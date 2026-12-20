import { describe, expect, it } from "vitest";
import { moveQuiz, nextUpQuiz, removeQuiz, upsertQuiz } from "./quizList";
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
});
