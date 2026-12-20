import type { PreparedQuiz } from "./types";

/** 同じ ID があれば中身だけ置き換え (並びは変えない)、無ければ末尾に足す。 */
export const upsertQuiz = (
  list: readonly PreparedQuiz[],
  quiz: PreparedQuiz,
): readonly PreparedQuiz[] =>
  list.some((item) => item.id === quiz.id)
    ? list.map((item) => (item.id === quiz.id ? quiz : item))
    : [...list, quiz];

/** 無い ID なら、同じ配列をそのまま返す。 */
export const removeQuiz = (list: readonly PreparedQuiz[], id: string): readonly PreparedQuiz[] =>
  list.some((item) => item.id === id) ? list.filter((item) => item.id !== id) : list;

/** `toIndex` は動かしたあとの並びでの位置。範囲の外は端に丸める。動かないときは同じ配列を返す。 */
export const moveQuiz = (
  list: readonly PreparedQuiz[],
  id: string,
  toIndex: number,
): readonly PreparedQuiz[] => {
  const from = list.findIndex((item) => item.id === id);
  const to = Math.min(Math.max(toIndex, 0), list.length - 1);
  const moved = list[from];
  if (!moved || from === to) return list;
  const rest = list.filter((item) => item.id !== id);
  return [...rest.slice(0, to), moved, ...rest.slice(to)];
};

/** 次に出す問題。一覧の順で、まだ出していない最初のもの。 */
export const nextUpQuiz = (
  list: readonly PreparedQuiz[],
  askedIds: readonly string[],
): PreparedQuiz | undefined => list.find((item) => !askedIds.includes(item.id));
