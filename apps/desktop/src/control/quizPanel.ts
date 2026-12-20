import { QUIZ_CHOICES, QUIZ_CHOICE_MAX_CHARS, QUIZ_QUESTION_MAX_CHARS } from "@gayagaya/shared";
import { parseQuizInput } from "../shared/quizInput";
import { dropIndex, lastAskedIndex, nextUpQuiz } from "../shared/quizList";
import type {
  PreparedQuiz,
  QuizStartResult,
  QuizState,
  RoomState,
  SaveQuizInput,
} from "../shared/types";
import { button, el } from "./dom";
import { countdownSeconds, quizControls } from "./quizControls";

/** 残り時間の表示を更新する間隔 (ミリ秒)。秒の切り替わりを見逃さない細かさ。 */
const COUNTDOWN_TICK_MS = 250;

export type QuizApi = Readonly<{
  save: (input: SaveQuizInput) => Promise<QuizStartResult>;
  remove: (id: string) => Promise<void>;
  move: (id: string, toIndex: number) => Promise<void>;
  start: (id: string) => Promise<QuizStartResult>;
  closeNow: () => Promise<void>;
  showFinalResults: () => Promise<void>;
  hide: () => Promise<void>;
}>;

export type QuizPanelView = Readonly<{
  room: RoomState | null;
  quiz: QuizState;
  notice: string | null;
  quizzes: readonly PreparedQuiz[];
  askedIds: readonly string[];
}>;

export type QuizPanel = Readonly<{
  element: HTMLElement;
  update: (view: QuizPanelView) => void;
}>;

const textInput = (placeholder: string, maxChars: number, label: string): HTMLInputElement => {
  const input = el("input");
  input.type = "text";
  input.placeholder = placeholder;
  input.maxLength = maxChars;
  input.setAttribute("aria-label", label);
  return input;
};

const iconButton = (
  glyph: string,
  label: string,
  onClick: () => void,
  className = "quiz-icon",
): HTMLButtonElement => {
  const node = button(glyph, onClick, className);
  node.setAttribute("aria-label", label);
  return node;
};

/**
 * 操作窓のクイズ欄。用意した問題の一覧と、行の場で開く編集欄。一覧は main が持ち、ここは表示と操作だけ。
 * 問題文・選択肢・正解は、編集のために main から戻ってくる (この窓の中だけ。サーバーへは出題のたびの ID と制限時間しか行かない)。
 * 一覧が変わるたびに行は作り直すが、編集欄・進行の表示・ボタンは 1 つの要素を持ち続ける (コメントが届くたびに入力が消えないように)。
 */
export const createQuizPanel = (api: QuizApi, onFailure: (error: unknown) => void): QuizPanel => {
  const panel = el("section", "quiz");
  let current: QuizPanelView = {
    room: null,
    quiz: { kind: "idle" },
    notice: null,
    quizzes: [],
    askedIds: [],
  };
  /** 編集中の問題。`id` が null なら新しい問題。 */
  let editing: { id: string | null } | null = null;
  let starting = false;
  let dragId: string | undefined;
  /** キーボードで動かした行の ID。作り直した一覧で、この行の取っ手にフォーカスを戻す。 */
  let focusGripId: string | undefined;
  let startButtons: HTMLButtonElement[] = [];
  let rendered: { quizzes: unknown; askedIds: unknown; open: boolean } | undefined;

  // 編集欄。1 つの要素を使い回し、開くたびに中身を入れ替える。
  const question = textInput("Question", QUIZ_QUESTION_MAX_CHARS, "Question");
  const choiceInputs = QUIZ_CHOICES.map((letter) =>
    textInput(`Choice ${letter}`, QUIZ_CHOICE_MAX_CHARS, `Choice ${letter}`),
  );
  const radios = QUIZ_CHOICES.map((letter) => {
    const radio = el("input");
    radio.type = "radio";
    radio.name = "quiz-correct";
    radio.value = letter;
    radio.setAttribute("aria-label", `Choice ${letter} is correct`);
    return radio;
  });
  const choices = el("div", "quiz-choices");
  QUIZ_CHOICES.forEach((letter, index) => {
    const row = el("label", "quiz-choice");
    row.append(
      radios[index] as HTMLInputElement,
      el("span", "quiz-letter", letter),
      choiceInputs[index] as HTMLInputElement,
    );
    choices.append(row);
  });
  const editorError = el("p", "quiz-error");
  const save = button(
    "Save",
    () => {
      const parsed = parseQuizInput({
        question: question.value,
        choices: choiceInputs.map((input) => input.value),
        correct: radios.find((radio) => radio.checked)?.value,
      });
      if (!parsed.ok) {
        editorError.textContent = parsed.message;
        return;
      }
      editorError.textContent = "";
      save.disabled = true;
      const id = editing?.id;
      void api
        .save(id ? { ...parsed.input, id } : parsed.input)
        .then((result) => {
          if (result.ok) closeEditor();
          else editorError.textContent = result.message;
        })
        .catch(onFailure)
        .finally(() => {
          save.disabled = false;
        });
    },
    "quiz-save",
  );
  const remove = button(
    "Delete",
    () => {
      const id = editing?.id;
      if (!id) return;
      void api.remove(id).then(closeEditor).catch(onFailure);
    },
    "danger",
  );
  const cancel = button("Cancel", () => closeEditor());
  const editorActions = el("div", "quiz-editor-actions");
  editorActions.append(remove, cancel, save);
  const editor = el("div", "quiz-editor");
  editor.setAttribute("role", "group");
  editor.setAttribute("aria-label", "Edit question");
  editor.append(question, choices, editorError, editorActions);

  const openEditor = (id: string | null): void => {
    const quiz = id === null ? undefined : current.quizzes.find((item) => item.id === id);
    editing = { id: quiz?.id ?? null };
    question.value = quiz?.question ?? "";
    choiceInputs.forEach((input, index) => {
      input.value = quiz?.choices[index] ?? "";
    });
    for (const radio of radios) radio.checked = quiz?.correct === radio.value;
    editorError.textContent = "";
    remove.hidden = quiz === undefined;
    renderBody();
    question.focus();
  };

  function closeEditor(): void {
    editing = null;
    renderBody();
  }

  // 一覧の上の欄。出題中・次の問題・全部出した、のどれかを出す。
  const status = el("div", "quiz-status");
  const progress = el("p", "quiz-progress");
  const closeNow = button("Close now", () => void api.closeNow().catch(onFailure));
  const startError = el("p", "quiz-error");
  const notice = el("p", "quiz-error");
  notice.setAttribute("role", "status");
  const hint = el("p", "note");

  const startPrepared = (id: string): void => {
    startError.textContent = "";
    starting = true;
    applyControls();
    void api
      .start(id)
      .then((result) => {
        if (!result.ok) startError.textContent = result.message;
      })
      .catch(onFailure)
      .finally(() => {
        starting = false;
        applyControls();
      });
  };

  const startButton = (id: string, label: string, className?: string): HTMLButtonElement => {
    const node = button(label, () => startPrepared(id), className);
    startButtons.push(node);
    return node;
  };

  const statusBlock = (): HTMLElement => {
    const { quizzes, askedIds, quiz } = current;
    if (quiz.kind === "open") {
      const number = lastAskedIndex(quizzes, askedIds) + 1;
      const live = el("div", "quiz-live");
      live.append(
        el(
          "p",
          "quiz-live-title",
          number > 0 ? `Question ${number} is open` : "A question is open",
        ),
        progress,
        closeNow,
      );
      return live;
    }
    const next = nextUpQuiz(quizzes, askedIds);
    if (next) {
      const block = el("div", "quiz-next");
      block.append(
        el("p", "quiz-next-label", "Up next"),
        el("p", "quiz-next-text", next.question),
        startButton(next.id, `Start question ${quizzes.indexOf(next) + 1}`, "primary"),
      );
      return block;
    }
    return el(
      "p",
      "note",
      quizzes.length > 0 ? "All questions asked" : "No questions yet. Add the first one below.",
    );
  };

  const list = el("ol", "quiz-list");

  function focusGrip(): void {
    if (focusGripId === undefined) return;
    list.querySelector<HTMLElement>(`[data-id="${CSS.escape(focusGripId)}"] .quiz-grip`)?.focus();
  }

  const moveTo = (id: string, toIndex: number): void => {
    void api
      .move(id, toIndex)
      .catch(onFailure)
      .finally(() => {
        // 一覧の更新は返事より先に届く。念のため、返事のあとにも戻す。
        focusGrip();
        focusGripId = undefined;
      });
  };

  const clearDropMarks = (): void => {
    for (const mark of list.querySelectorAll(".drop-before, .drop-after")) {
      mark.classList.remove("drop-before", "drop-after");
    }
  };

  const row = (quiz: PreparedQuiz, index: number): HTMLElement => {
    const number = index + 1;
    const asked = current.askedIds.includes(quiz.id);
    const item = el("li", "quiz-row");
    item.dataset.id = quiz.id;

    const grip = iconButton(
      "⠿",
      `Reorder question ${number}. Alt plus arrow up or down moves it.`,
      () => {},
      "quiz-icon quiz-grip",
    );
    grip.draggable = true;
    grip.title = "Drag, or press Alt+↑ / Alt+↓";
    grip.addEventListener("dragstart", (event) => {
      dragId = quiz.id;
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", quiz.id);
        event.dataTransfer.setDragImage(item, 0, 0);
      }
      item.classList.add("dragging");
    });
    grip.addEventListener("dragend", () => {
      dragId = undefined;
      item.classList.remove("dragging");
      clearDropMarks();
    });
    grip.addEventListener("keydown", (event) => {
      if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      event.preventDefault();
      const target = index + (event.key === "ArrowUp" ? -1 : 1);
      if (target < 0 || target >= current.quizzes.length) return;
      focusGripId = quiz.id;
      moveTo(quiz.id, target);
    });

    const inLowerHalf = (event: DragEvent): boolean => {
      const box = item.getBoundingClientRect();
      return event.clientY > box.top + box.height / 2;
    };
    item.addEventListener("dragover", (event) => {
      if (dragId === undefined) return;
      event.preventDefault();
      clearDropMarks();
      item.classList.add(inLowerHalf(event) ? "drop-after" : "drop-before");
    });
    item.addEventListener("drop", (event) => {
      if (dragId === undefined) return;
      event.preventDefault();
      const dropped = dragId;
      const to = dropIndex(current.quizzes, dropped, quiz.id, inLowerHalf(event));
      dragId = undefined;
      clearDropMarks();
      if (to !== null) moveTo(dropped, to);
    });

    const mark = el("span", "quiz-num", asked ? "✓" : String(number));
    mark.setAttribute("aria-label", asked ? `Question ${number}, asked` : `Question ${number}`);
    const text = el("span", "quiz-text", quiz.question);
    text.title = quiz.question;
    const start = startButton(quiz.id, "Start", "quiz-start");
    start.setAttribute("aria-label", `Start question ${number}`);
    item.append(
      grip,
      mark,
      text,
      el("span", "quiz-meta", `${quiz.choices.length} choices`),
      iconButton("✎", `Edit question ${number}`, () => openEditor(quiz.id)),
      start,
    );
    return item;
  };

  const editorRow = (): HTMLElement => {
    const item = el("li", "quiz-row quiz-row-editing");
    item.append(editor);
    return item;
  };

  const add = button("Add question", () => openEditor(null), "quiz-add");
  const reorderHint = el(
    "p",
    "note quiz-reorder-hint",
    "Drag a row by its handle, or press Alt+↑ / Alt+↓ on it, to reorder.",
  );
  const showFinal = button(
    "Show final results",
    () => void api.showFinalResults().catch(onFailure),
  );
  const hide = button("Hide", () => void api.hide().catch(onFailure));
  const actions = el("div", "actions quiz-actions");
  actions.append(showFinal, hide);

  panel.append(
    el("h2", undefined, "Quiz"),
    status,
    startError,
    list,
    add,
    reorderHint,
    notice,
    hint,
    actions,
  );

  /** 状態欄と一覧の行を作り直す。編集欄の入力は保つ (作り直しで外れるフォーカスと選択も戻す)。 */
  function renderBody(): void {
    const { quizzes, askedIds, quiz } = current;
    rendered = { quizzes, askedIds, open: quiz.kind === "open" };
    if (editing?.id && !quizzes.some((item) => item.id === editing?.id)) editing = null;
    const active = document.activeElement;
    const keep =
      active instanceof HTMLInputElement && editor.contains(active)
        ? { input: active, from: active.selectionStart, to: active.selectionEnd }
        : null;

    startButtons = [];
    status.replaceChildren(statusBlock());
    const rows = quizzes.map((item, index) =>
      editing?.id === item.id ? editorRow() : row(item, index),
    );
    if (editing?.id === null) rows.push(editorRow());
    list.replaceChildren(...rows);
    list.hidden = rows.length === 0;
    add.disabled = editing?.id === null;
    reorderHint.hidden = quizzes.length < 2;

    if (keep) {
      keep.input.focus();
      if (keep.from !== null && keep.to !== null) keep.input.setSelectionRange(keep.from, keep.to);
    }
    focusGrip();
    applyControls();
  }

  let ticker: ReturnType<typeof setInterval> | undefined;

  const renderProgress = (): void => {
    const { quiz } = current;
    if (quiz.kind !== "open") {
      progress.textContent = "";
      return;
    }
    const seconds = countdownSeconds(quiz.closesAt, Date.now());
    progress.textContent = `${quiz.answerCount} answered · ${seconds}s left`;
  };

  function applyControls(): void {
    const controls = quizControls(current.room, current.quiz);
    for (const node of startButtons) node.disabled = !controls.canStart || starting;
    closeNow.disabled = !controls.canClose;
    showFinal.disabled = !controls.canShowFinal;
    hide.disabled = !controls.canHide;
    hint.textContent = controls.hint ?? "";
    hint.hidden = controls.hint === null;
  }

  function render(): void {
    panel.hidden = !quizControls(current.room, current.quiz).visible;
    notice.textContent = current.notice ?? "";
    const open = current.quiz.kind === "open";
    if (
      rendered === undefined ||
      rendered.quizzes !== current.quizzes ||
      rendered.askedIds !== current.askedIds ||
      rendered.open !== open
    ) {
      renderBody();
    } else {
      applyControls();
    }
    renderProgress();
    if (open && ticker === undefined) {
      ticker = setInterval(renderProgress, COUNTDOWN_TICK_MS);
    } else if (!open && ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
  }

  render();
  return {
    element: panel,
    update: (view) => {
      current = view;
      render();
    },
  };
};
