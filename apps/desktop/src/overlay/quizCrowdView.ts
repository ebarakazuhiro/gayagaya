import type { QuizChoice } from "@gayagaya/shared";
import type { QuizCrowdMember } from "../shared/types";
import { prefersReducedMotion } from "./motion";
import {
  crowdCounts,
  crowdSlots,
  figurePose,
  figureSizeFor,
  groupByChoice,
  lobbySlots,
  stepToward,
  toneOf,
} from "./quizCrowd";
import { t } from "./texts";

const SVG_NS = "http://www.w3.org/2000/svg";
/** 人数が変わった数字を、いったん大きくして戻すまでの時間 (ミリ秒)。 */
const COUNT_BUMP_MS = 150;

const svgNode = (tag: string, attrs: Readonly<Record<string, string>>): SVGElement => {
  const created = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) created.setAttribute(name, value);
  return created as SVGElement;
};

/** アプリのアイコンと同じ、丸い頭と楕円の体の人。腕は、正解の発表のときだけ見せる。色は `color` で決める (まだ答えていない人は、あとで色を付け直す)。 */
const figureElement = (tone: string): HTMLElement => {
  const figure = document.createElement("div");
  figure.className = "quiz-figure";
  figure.style.color = tone;
  const svg = svgNode("svg", { viewBox: "0 0 40 62", "aria-hidden": "true" });
  svg.append(
    svgNode("path", {
      class: "quiz-figure-arms",
      d: "M8 42 L3 12 M32 42 L37 12",
      stroke: "currentColor",
      "stroke-width": "5.5",
      "stroke-linecap": "round",
      fill: "none",
    }),
    svgNode("circle", { cx: "20", cy: "15", r: "9.5", fill: "currentColor" }),
    svgNode("ellipse", { cx: "20", cy: "46", rx: "14", ry: "15", fill: "currentColor" }),
  );
  figure.append(svg);
  return figure;
};

type Figure = {
  readonly el: HTMLElement;
  readonly seed: number;
  choice: QuizChoice;
  x: number | null;
  y: number;
  z: number;
};

/** まだ答えていない人。名前のない人なので、並びの番号だけで持つ。 */
type Waiting = { readonly el: HTMLElement; readonly seed: number; x: number | null; y: number };

export type Lobby = Readonly<{ strip: HTMLElement; label: HTMLElement }>;

type Target = Readonly<{ x: number; y: number; z: number }>;

export type CrowdView = Readonly<{
  /** 札の中に観客の層を作り、選択肢の枠と人数の数字を結ぶ。すでにいる観客は、新しい札へ引き継ぐ。 */
  mount: (
    card: HTMLElement,
    cells: readonly HTMLElement[],
    counts: readonly HTMLElement[],
    lobby: Lobby,
  ) => void;
  /**
   * 観客の今の選択肢と、まだ答えていない人の数を渡す。`correct` を渡すと、その枠の観客は腕を上げて跳ね、ほかは薄くなる
   * (まだ答えていない人も薄くなる)。
   */
  update: (
    crowd: readonly QuizCrowdMember[],
    notAnswered: number,
    correct: QuizChoice | null,
  ) => void;
  /** 動きを止めて、観客を全員下げる。 */
  stop: () => void;
}>;

/**
 * 答えた人を、選択肢の枠の下に立つ小さな観客として出す。人ごとの番号で同じ人を追い、選択肢が変わったらその枠へ歩かせる。
 * requestAnimationFrame で動かし、`stop` (クイズの層が隠れるとき) で止める。動きを減らす設定では、歩かず、跳ねず、立ち位置へ直接置く。
 */
export const createCrowdView = (): CrowdView => {
  const figures = new Map<number, Figure>();
  let layer: HTMLElement | null = null;
  let card: HTMLElement | null = null;
  let cells: readonly HTMLElement[] = [];
  let counts: readonly HTMLElement[] = [];
  let lobby: Lobby | null = null;
  const waiting: Waiting[] = [];
  let crowd: readonly QuizCrowdMember[] = [];
  let correct: QuizChoice | null = null;
  let shownCounts: readonly number[] = [];
  let frameId: number | undefined;
  let reduced = false;

  const cancel = (): void => {
    if (frameId !== undefined) cancelAnimationFrame(frameId);
    frameId = undefined;
  };

  const showCounts = (): void => {
    const next = crowdCounts(crowd, cells.length);
    next.forEach((count, i) => {
      const el = counts[i];
      if (!el || shownCounts[i] === count) return;
      el.textContent = String(count);
      if (reduced || shownCounts[i] === undefined) return;
      el.classList.add("is-bump");
      window.setTimeout(() => el.classList.remove("is-bump"), COUNT_BUMP_MS);
    });
    shownCounts = next;
  };

  const frame = (now: number): void => {
    frameId = requestAnimationFrame(frame);
    if (!card || !layer) return;
    const host = card;
    const cardRect = host.getBoundingClientRect();
    // 答えた人も答えていない人も、同じ大きさにする (答えた人が立つ枠へ歩くあいだに、大きさが変わらないように)。
    const size = figureSizeFor(host.clientWidth, crowd.length + waiting.length);
    const stripRect = lobby?.strip.getBoundingClientRect();
    const lobbyLayout =
      lobby && stripRect
        ? {
            strip: {
              x: stripRect.left - cardRect.left,
              y: stripRect.top - cardRect.top,
              w: stripRect.width,
              h: stripRect.height,
            },
            labelWidth: lobby.label.offsetWidth,
            gap: host.clientWidth * 0.015,
            figure: size,
          }
        : null;
    // 答えた人は、まだ答えていない人の列の先頭から歩き出す (その人が列から抜けたように見せる)。
    const spawn = lobbyLayout ? lobbySlots({ ...lobbyLayout, count: 1 })[0] : undefined;
    const targets = new Map<number, Target>();
    groupByChoice(crowd, cells.length).forEach((group, i) => {
      const cell = cells[i]?.getBoundingClientRect();
      if (!cell) return;
      const slots = crowdSlots({
        rect: {
          x: cell.left - cardRect.left,
          y: cell.top - cardRect.top,
          w: cell.width,
          h: cell.height,
        },
        count: group.length,
        figure: size,
        leftPad: host.clientWidth * 0.012,
      });
      group.forEach((member, n) => {
        const slot = slots[n];
        if (slot) targets.set(member.key, { x: slot.x, y: slot.y, z: slot.z });
      });
    });

    for (const [key, figure] of figures) {
      const target = targets.get(key);
      if (!target) continue;
      const from = figure.x === null ? (spawn ?? target) : { x: figure.x, y: figure.y };
      const stepped = reduced
        ? { x: target.x, y: target.y, moving: false }
        : stepToward(from, target);
      figure.x = stepped.x;
      figure.y = stepped.y;
      figure.z = target.z;
      const cheer = correct !== null && figure.choice === correct;
      const { lift, rotate } = figurePose({
        now,
        seed: figure.seed,
        moving: stepped.moving,
        cheer,
        height: size.height,
        reduced,
      });
      const { style, classList } = figure.el;
      style.width = `${size.width}px`;
      style.height = `${size.height}px`;
      style.zIndex = String(figure.z);
      style.transform = `translate(${stepped.x}px, ${stepped.y - lift}px) rotate(${rotate}deg)`;
      classList.toggle("is-cheer", cheer);
      classList.toggle("is-dim", correct !== null && !cheer);
    }

    if (lobbyLayout) {
      const slots = lobbySlots({ ...lobbyLayout, count: waiting.length });
      waiting.forEach((person, i) => {
        const slot = slots[i];
        if (!slot) return;
        person.x = slot.x;
        person.y = slot.y;
        const { lift, rotate } = figurePose({
          now,
          seed: person.seed,
          moving: false,
          cheer: false,
          height: size.height,
          reduced,
        });
        const { style, classList } = person.el;
        style.width = `${size.width}px`;
        style.height = `${size.height}px`;
        // 次に答える人の番号と同じ色にする (答えた人が、そのまま同じ色で歩き出すように)。
        style.color = toneOf(crowd.length + i);
        style.zIndex = String(slot.z);
        style.transform = `translate(${slot.x}px, ${slot.y - lift}px) rotate(${rotate}deg)`;
        classList.toggle("is-dim", correct !== null);
      });
    }
  };

  const showLobby = (notAnswered: number): void => {
    while (waiting.length < notAnswered) {
      const created: Waiting = {
        el: figureElement(toneOf(waiting.length)),
        seed: Math.random() * Math.PI * 2,
        x: null,
        y: 0,
      };
      waiting.push(created);
      layer?.append(created.el);
    }
    // 抜けるのは列の後ろから。先頭が答えた人になって歩き出すので、残る人は前へ詰める。
    while (waiting.length > notAnswered) waiting.pop()?.el.remove();
    if (lobby) lobby.label.textContent = t.quizNotAnswered(notAnswered);
  };

  return {
    mount: (nextCard, nextCells, nextCounts, nextLobby) => {
      cancel();
      layer?.remove();
      layer = document.createElement("div");
      layer.className = "quiz-crowd";
      layer.setAttribute("aria-hidden", "true");
      for (const figure of figures.values()) layer.append(figure.el);
      for (const person of waiting) layer.append(person.el);
      lobby = nextLobby;
      nextCard.append(layer);
      card = nextCard;
      cells = nextCells;
      counts = nextCounts;
      shownCounts = [];
      reduced = prefersReducedMotion();
      showCounts();
      frameId = requestAnimationFrame(frame);
    },
    update: (nextCrowd, notAnswered, nextCorrect) => {
      crowd = nextCrowd;
      correct = nextCorrect;
      showLobby(notAnswered);
      for (const { key, choice } of crowd) {
        const known = figures.get(key);
        if (known) {
          known.choice = choice;
          continue;
        }
        const created: Figure = {
          el: figureElement(toneOf(key)),
          seed: Math.random() * Math.PI * 2,
          choice,
          x: null,
          y: 0,
          z: 0,
        };
        figures.set(key, created);
        layer?.append(created.el);
      }
      showCounts();
    },
    stop: () => {
      cancel();
      layer?.remove();
      layer = null;
      card = null;
      figures.clear();
      waiting.length = 0;
      lobby = null;
      crowd = [];
      correct = null;
      shownCounts = [];
    },
  };
};
