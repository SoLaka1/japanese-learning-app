import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookMarked,
  BookOpen,
  Brain,
  Check,
  ChevronRight,
  Flame,
  Library,
  ListChecks,
  RotateCcw,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import { AudioProvider, SpeakButton } from "./audio";
import { ALL_WORDS, LEVELS, VOCAB, type Level, type Word } from "./vocab";
import { ALL_GRAMMAR, GRAMMAR, type GrammarPoint } from "./grammar";

type Progress = ApiResponse<typeof api, "getState">["progress"][number];
type GrammarProgress =
  ApiResponse<typeof api, "getState">["grammarProgress"][number];
type Grade = "known" | "fuzzy" | "unknown";
type Tab = "learn" | "grammar" | "review" | "quiz" | "list";

function localDay(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = copy[i];
    const b = copy[j];
    if (a !== undefined && b !== undefined) {
      copy[i] = b;
      copy[j] = a;
    }
  }
  return copy;
}

function streakDays(activityDays: Set<string>): number {
  let cursor = new Date();
  if (!activityDays.has(localDay(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activityDays.has(localDay(cursor))) return 0;
  }
  let count = 0;
  while (activityDays.has(localDay(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

function dueLabel(
  progress: { status: string; dueAt: string } | undefined,
): string {
  if (!progress) return "未学";
  if (progress.status === "mastered") return "已掌握";
  const due = new Date(progress.dueAt).getTime();
  const now = Date.now();
  if (due <= now) return "待复习";
  const days = Math.ceil((due - now) / (24 * 60 * 60 * 1000));
  return days <= 1 ? "明天复习" : `${days} 天后复习`;
}

export function App() {
  const [level, setLevel] = useState<Level>("N5");
  const [tab, setTab] = useState<Tab>("learn");
  const [notice, setNotice] = useState("");
  const queryClient = useQueryClient();

  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
  });

  const progressMap = useMemo(() => {
    const map = new Map<string, Progress>();
    for (const row of state.data?.progress ?? []) map.set(row.wordKey, row);
    return map;
  }, [state.data]);

  const dueWords = useMemo(() => {
    const now = Date.now();
    return ALL_WORDS.filter((w) => {
      const p = progressMap.get(w.key);
      return p !== undefined && new Date(p.dueAt).getTime() <= now;
    }).sort((a, b) => {
      const pa = progressMap.get(a.key);
      const pb = progressMap.get(b.key);
      return (
        new Date(pa?.dueAt ?? 0).getTime() - new Date(pb?.dueAt ?? 0).getTime()
      );
    });
  }, [progressMap]);

  const grammarProgressMap = useMemo(() => {
    const map = new Map<string, GrammarProgress>();
    for (const row of state.data?.grammarProgress ?? [])
      map.set(row.grammarKey, row);
    return map;
  }, [state.data]);

  const dueGrammar = useMemo(() => {
    const now = Date.now();
    return ALL_GRAMMAR.filter((g) => {
      const p = grammarProgressMap.get(g.key);
      return p !== undefined && new Date(p.dueAt).getTime() <= now;
    }).sort((a, b) => {
      const pa = grammarProgressMap.get(a.key);
      const pb = grammarProgressMap.get(b.key);
      return (
        new Date(pa?.dueAt ?? 0).getTime() - new Date(pb?.dueAt ?? 0).getTime()
      );
    });
  }, [grammarProgressMap]);

  const stats = useMemo(() => {
    const rows = state.data?.progress ?? [];
    const grammarRows = state.data?.grammarProgress ?? [];
    const activity = state.data?.activity ?? [];
    const today = activity.find((a) => a.day === localDay());
    return {
      learned: rows.length,
      mastered: rows.filter((r) => r.status === "mastered").length,
      grammarLearned: grammarRows.length,
      grammarMastered: grammarRows.filter((r) => r.status === "mastered")
        .length,
      todayReviews: today?.reviews ?? 0,
      todayQuiz: today?.quiz ?? 0,
      streak: streakDays(new Set(activity.map((a) => a.day))),
    };
  }, [state.data]);

  const levelLearned = VOCAB[level].filter((w) => progressMap.has(w.key)).length;
  const levelPct = Math.round((levelLearned / VOCAB[level].length) * 100);

  const grade = useMutation({
    mutationFn: (args: { word: Word; grade: Grade }) =>
      api.gradeWord({
        wordKey: args.word.key,
        level: args.word.level,
        word: args.word.word,
        day: localDay(),
        grade: args.grade,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: () => setNotice("保存失败，请检查网络后重试。"),
  });

  const gradeGrammar = useMutation({
    mutationFn: (args: { point: GrammarPoint; grade: Grade }) =>
      api.gradeGrammar({
        grammarKey: args.point.key,
        level: args.point.level,
        form: args.point.form,
        day: localDay(),
        grade: args.grade,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: () => setNotice("保存失败，请检查网络后重试。"),
  });

  const tabs: { id: Tab; label: string; icon: typeof BookOpen; badge?: number }[] = [
    { id: "learn", label: "学习", icon: BookOpen },
    { id: "grammar", label: "语法", icon: BookMarked },
    {
      id: "review",
      label: "复习",
      icon: Brain,
      badge: dueWords.length + dueGrammar.length,
    },
    { id: "quiz", label: "测验", icon: ListChecks },
    { id: "list", label: "词库", icon: Library },
  ];

  return (
    <AudioProvider onError={setNotice}>
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">

      <main className="mx-auto w-full max-w-xl px-4 pb-32">
        {/* Level switch + stats */}
        <section aria-label="学习概览" className="pt-3">
          <div className="flex items-center justify-between gap-3">
            <div
              className="flex rounded-full bg-[var(--surface-alt)] p-1"
              role="group"
              aria-label="选择词库等级"
            >
              {LEVELS.map((lv) => (
                <button
                  key={lv}
                  type="button"
                  aria-pressed={level === lv}
                  onClick={() => setLevel(lv)}
                  className={`min-h-10 rounded-full px-3.5 text-base font-semibold transition-colors ${
                    level === lv
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "text-[var(--dim)]"
                  }`}
                >
                  {lv}
                </button>
              ))}
            </div>
            <p className="flex items-center gap-1 text-sm font-medium text-[var(--dim)]">
              <Flame size={18} className="text-[var(--shu)]" aria-hidden />
              连续 {stats.streak} 天
            </p>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            <Stat label="已学单词" value={`${stats.learned}`} sub={`/ ${ALL_WORDS.length}`} />
            <Stat
              label="已学语法"
              value={`${stats.grammarLearned}`}
              sub={`/ ${ALL_GRAMMAR.length}`}
            />
            <Stat label="今日复习" value={`${stats.todayReviews}`} />
            <Stat label="今日测验" value={`${stats.todayQuiz}`} />
          </div>
          <p className="mt-1.5 text-center text-xs text-[var(--dim)]">
            已掌握单词 {stats.mastered} 个 · 已掌握语法 {stats.grammarMastered} 条
          </p>

          <div className="mt-2">
            <div className="flex justify-between text-xs text-[var(--dim)]">
              <span>
                {level} 进度 {levelLearned} / {VOCAB[level].length} 词
              </span>
              <span>{levelPct}%</span>
            </div>
            <div
              className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]"
              role="progressbar"
              aria-valuenow={levelPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${level} 学习进度`}
            >
              <div
                className="h-full rounded-full bg-[var(--shu)] transition-all"
                style={{ width: `${levelPct}%` }}
              />
            </div>
          </div>
        </section>

        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-sm">
            {notice}
          </p>
        )}

        {state.isPending ? (
          <p className="py-16 text-center text-[var(--dim)]">加载学习进度中…</p>
        ) : state.isError ? (
          <div className="py-16 text-center">
            <p className="text-[var(--dim)]">进度加载失败。</p>
            <button
              type="button"
              onClick={() => state.refetch()}
              className="mt-3 min-h-11 rounded-full bg-[var(--accent)] px-6 font-semibold text-[var(--on-accent)]"
            >
              重新加载
            </button>
          </div>
        ) : (
          <>
            {tab === "learn" && (
              <LearnDeck
                key={`learn-${level}`}
                level={level}
                progressMap={progressMap}
                onGrade={(word, g) => grade.mutate({ word, grade: g })}
              />
            )}
            {tab === "grammar" && (
              <GrammarSection
                key={`grammar-${level}`}
                level={level}
                grammarProgressMap={grammarProgressMap}
                onGrade={(point, g) => gradeGrammar.mutate({ point, grade: g })}
                onNotice={setNotice}
              />
            )}
            {tab === "review" && (
              <ReviewSection
                dueWords={dueWords}
                progressMap={progressMap}
                onGrade={(word, g) => grade.mutate({ word, grade: g })}
                dueGrammar={dueGrammar}
                grammarProgressMap={grammarProgressMap}
                onGradeGrammar={(point, g) =>
                  gradeGrammar.mutate({ point, grade: g })
                }
                onGoLearn={() => setTab("learn")}
                onGoGrammar={() => setTab("grammar")}
              />
            )}
            {tab === "quiz" && (
              <Quiz key={`quiz-${level}`} level={level} onNotice={setNotice} />
            )}
            {tab === "list" && (
              <WordList level={level} progressMap={progressMap} onNotice={setNotice} />
            )}
          </>
        )}
      </main>

      {/* Bottom tab bar */}
      <nav
        aria-label="主导航"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--border)] bg-[var(--surface)] pb-safe"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5">
          {tabs.map(({ id, label, icon: Icon, badge }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-medium ${
                tab === id ? "text-[var(--accent)]" : "text-[var(--dim)]"
              }`}
            >
              <Icon size={24} aria-hidden />
              {label}
              {badge !== undefined && badge > 0 && (
                <span className="absolute right-[calc(50%-26px)] top-2 min-w-5 rounded-full bg-[var(--shu)] px-1 text-center text-xs font-bold leading-5 text-white">
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>
    </div>
    </AudioProvider>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface)] px-1 py-1.5">
      <p className="text-lg font-bold leading-6">
        {value}
        {sub && <span className="text-xs font-normal text-[var(--dim)]"> {sub}</span>}
      </p>
      <p className="mt-0.5 text-xs text-[var(--dim)]">{label}</p>
    </div>
  );
}

/* ---------------- Flashcard deck (learn + review) ---------------- */

function Flashcard({
  word,
  progress,
  flipped,
  onFlip,
}: {
  word: Word;
  progress: Progress | undefined;
  flipped: boolean;
  onFlip: () => void;
}) {
  return (
    <div className="flip-scene h-[262px]">
      <div className={`flip-inner ${flipped ? "flipped" : ""}`}>
        {/* Front */}
        <div className="flip-face flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--dim)]">
            <span className="rounded-full bg-[var(--surface-alt)] px-2.5 py-1 font-semibold">
              {word.level} · {word.pos}
            </span>
            <span>{dueLabel(progress)}</span>
          </div>
          <button
            type="button"
            onClick={onFlip}
            aria-label={`单词 ${word.word}，点击翻面看释义`}
            className="flex flex-1 flex-col items-center justify-center gap-2"
          >
            <span className="jp text-6xl font-semibold leading-tight">{word.word}</span>
            <span className="jp text-xl text-[var(--dim)]">{word.reading}</span>
            <span className="mt-1 text-sm text-[var(--dim)]">想一想意思，点卡片翻面</span>
          </button>
          <SpeakButton
            text={word.reading}
            label="听发音"
            ariaLabel={`播放 ${word.word} 的发音`}
            className="mx-auto flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 font-semibold text-[var(--on-accent)]"
          />
        </div>

        {/* Back */}
        <div className="flip-face flip-back flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--dim)]">
            <span className="jp text-lg text-[var(--text)]">
              {word.word}（{word.reading}）
            </span>
            <span className="rounded-full bg-[var(--surface-alt)] px-2.5 py-1 font-semibold">
              {word.pos}
            </span>
          </div>
          <button
            type="button"
            onClick={onFlip}
            aria-label="点击翻回正面"
            className="flex flex-1 flex-col items-center justify-center gap-4 text-center"
          >
            <span className="text-4xl font-bold">{word.meaning}</span>
            <span className="block">
              <span className="jp block text-xl leading-relaxed">{word.example}</span>
              <span className="mt-1 block text-base text-[var(--dim)]">{word.exampleZh}</span>
            </span>
          </button>
          <div className="flex justify-center gap-2">
            <SpeakButton
              text={word.reading}
              label="单词"
              ariaLabel={`播放 ${word.word} 的发音`}
              className="flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-5 font-semibold text-[var(--on-accent)]"
            />
            <SpeakButton
              text={word.example}
              label="例句"
              ariaLabel="播放例句发音"
              className="flex min-h-12 items-center gap-2 rounded-full bg-[var(--surface-alt)] px-5 font-semibold"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function GradeButtons({
  flipped,
  onGrade,
  onSkip,
}: {
  flipped: boolean;
  onGrade: (g: Grade) => void;
  onSkip: () => void;
}) {
  const base =
    "min-h-12 flex-1 rounded-2xl text-lg font-bold transition-opacity disabled:opacity-35";
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!flipped}
          onClick={() => onGrade("unknown")}
          className={`${base} bg-[var(--shu)] text-white`}
        >
          不认识
        </button>
        <button
          type="button"
          disabled={!flipped}
          onClick={() => onGrade("fuzzy")}
          className={`${base} bg-[#e8a33d] text-white`}
        >
          模糊
        </button>
        <button
          type="button"
          disabled={!flipped}
          onClick={() => onGrade("known")}
          className={`${base} bg-[var(--matcha)] text-white`}
        >
          认识
        </button>
      </div>
      <button
        type="button"
        onClick={onSkip}
        className="mx-auto flex min-h-9 items-center gap-1 px-4 text-sm text-[var(--dim)]"
      >
        跳过这个词 <ChevronRight size={16} aria-hidden />
      </button>
    </div>
  );
}

function Deck({
  queue,
  progressMap,
  onGrade,
  doneTitle,
  doneText,
  onRestart,
  restartLabel,
}: {
  queue: Word[];
  progressMap: Map<string, Progress>;
  onGrade: (word: Word, g: Grade) => void;
  doneTitle: string;
  doneText: string;
  onRestart: () => void;
  restartLabel: string;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [counts, setCounts] = useState<Record<Grade, number>>({
    known: 0,
    fuzzy: 0,
    unknown: 0,
  });

  const word = queue[index];

  if (!word) {
    return (
      <div className="mt-6 rounded-3xl bg-[var(--surface)] p-8 text-center">
        <p className="jp text-5xl" aria-hidden>
          終
        </p>
        <h2 className="mt-3 text-xl font-bold">{doneTitle}</h2>
        <p className="mt-2 text-[var(--dim)]">{doneText}</p>
        {(counts.known > 0 || counts.fuzzy > 0 || counts.unknown > 0) && (
          <p className="mt-3 text-sm text-[var(--dim)]">
            本组：认识 {counts.known} · 模糊 {counts.fuzzy} · 不认识 {counts.unknown}
          </p>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="mt-5 min-h-12 rounded-full bg-[var(--accent)] px-7 font-semibold text-[var(--on-accent)]"
        >
          {restartLabel}
        </button>
      </div>
    );
  }

  const advance = () => {
    setFlipped(false);
    setIndex((i) => i + 1);
  };

  return (
    <div className="mt-2">
      <div className="mb-1.5 flex items-center justify-between text-sm text-[var(--dim)]">
        <span>
          第 {index + 1} / {queue.length} 个
        </span>
        <span>
          认识 {counts.known} · 模糊 {counts.fuzzy} · 不认识 {counts.unknown}
        </span>
      </div>
      <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-alt)]">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all"
          style={{ width: `${(index / queue.length) * 100}%` }}
        />
      </div>
      <Flashcard
        word={word}
        progress={progressMap.get(word.key)}
        flipped={flipped}
        onFlip={() => setFlipped((f) => !f)}
      />
      <GradeButtons
        flipped={flipped}
        onSkip={advance}
        onGrade={(g) => {
          onGrade(word, g);
          setCounts((c) => ({ ...c, [g]: c[g] + 1 }));
          advance();
        }}
      />
      <p className="text-center text-xs text-[var(--dim)]">
        「不认识」10 分钟后再复习，「模糊」明天，「认识」按间隔拉长
      </p>
    </div>
  );
}

function LearnDeck({
  level,
  progressMap,
  onGrade,
}: {
  level: Level;
  progressMap: Map<string, Progress>;
  onGrade: (word: Word, g: Grade) => void;
}) {
  const [seed, setSeed] = useState(0);
  const queue = useMemo(() => {
    void seed;
    const words = VOCAB[level];
    const fresh = words.filter((w) => !progressMap.has(w.key));
    if (fresh.length > 0) return fresh.slice(0, 20);
    const learning = words.filter(
      (w) => progressMap.get(w.key)?.status !== "mastered",
    );
    if (learning.length > 0) return shuffle(learning).slice(0, 20);
    return shuffle(words).slice(0, 20);
    // Snapshot the batch when the deck (re)mounts or the user asks for more;
    // grading updates progressMap but must not reshuffle mid-batch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, seed]);

  const freshCount = VOCAB[level].filter((w) => !progressMap.has(w.key)).length;

  return (
    <section aria-label={`${level} 单词学习`}>
      <h2 className="mt-3 text-base font-bold">
        {freshCount > 0 ? `学新词 · ${level} 还剩 ${freshCount} 个未学` : `${level} 巩固练习`}
      </h2>
      <Deck
        key={seed}
        queue={queue}
        progressMap={progressMap}
        onGrade={onGrade}
        doneTitle="这一组学完了"
        doneText="评级已保存，到期后会出现在「复习」里。"
        onRestart={() => setSeed((s) => s + 1)}
        restartLabel="再来一组"
      />
    </section>
  );
}

function ReviewSection({
  dueWords,
  progressMap,
  onGrade,
  dueGrammar,
  grammarProgressMap,
  onGradeGrammar,
  onGoLearn,
  onGoGrammar,
}: {
  dueWords: Word[];
  progressMap: Map<string, Progress>;
  onGrade: (word: Word, g: Grade) => void;
  dueGrammar: GrammarPoint[];
  grammarProgressMap: Map<string, GrammarProgress>;
  onGradeGrammar: (point: GrammarPoint, g: Grade) => void;
  onGoLearn: () => void;
  onGoGrammar: () => void;
}) {
  const [mode, setMode] = useState<"words" | "grammar">(
    dueWords.length === 0 && dueGrammar.length > 0 ? "grammar" : "words",
  );
  const [seed, setSeed] = useState(0);
  const wordQueue = useMemo(() => {
    void seed;
    return dueWords.slice(0, 50);
    // Snapshot on mount / restart only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  const grammarQueue = useMemo(() => {
    void seed;
    return dueGrammar.slice(0, 50);
    // Snapshot on mount / restart only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  return (
    <section aria-label="到期复习">
      <h2 className="mt-3 text-base font-bold">到期复习</h2>
      <div
        className="mt-3 flex rounded-full bg-[var(--surface-alt)] p-1"
        role="group"
        aria-label="选择复习类型"
      >
        {(
          [
            ["words", `单词 (${dueWords.length})`],
            ["grammar", `语法 (${dueGrammar.length})`],
          ] as ["words" | "grammar", string][]
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-10 flex-1 rounded-full font-semibold transition-colors ${
              mode === m
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "text-[var(--dim)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "words" ? (
        wordQueue.length === 0 ? (
          <EmptyReview
            title="现在没有到期的词"
            text="学过的词会按间隔重复的节奏到期，回来清掉它们记忆最牢。"
            buttonLabel="去学新词"
            onGo={onGoLearn}
          />
        ) : (
          <Deck
            key={`w-${seed}`}
            queue={wordQueue}
            progressMap={progressMap}
            onGrade={onGrade}
            doneTitle="单词复习清完了"
            doneText="到期词已全部过完，明天见。"
            onRestart={() => setSeed((s) => s + 1)}
            restartLabel="检查新到期词"
          />
        )
      ) : grammarQueue.length === 0 ? (
        <EmptyReview
          title="现在没有到期的语法"
          text="学过的语法会按间隔重复的节奏到期，回来清掉它们记忆最牢。"
          buttonLabel="去学语法"
          onGo={onGoGrammar}
        />
      ) : (
        <GrammarDeck
          key={`g-${seed}`}
          queue={grammarQueue}
          grammarProgressMap={grammarProgressMap}
          onGrade={onGradeGrammar}
          doneTitle="语法复习清完了"
          doneText="到期语法已全部过完，明天见。"
          onRestart={() => setSeed((s) => s + 1)}
          restartLabel="检查新到期语法"
        />
      )}
    </section>
  );
}

function EmptyReview({
  title,
  text,
  buttonLabel,
  onGo,
}: {
  title: string;
  text: string;
  buttonLabel: string;
  onGo: () => void;
}) {
  return (
    <div className="mt-4 rounded-3xl bg-[var(--surface)] p-8 text-center">
      <p className="jp text-5xl" aria-hidden>
        休
      </p>
      <h3 className="mt-3 text-xl font-bold">{title}</h3>
      <p className="mt-2 text-[var(--dim)]">{text}</p>
      <button
        type="button"
        onClick={onGo}
        className="mt-5 min-h-12 rounded-full bg-[var(--accent)] px-7 font-semibold text-[var(--on-accent)]"
      >
        {buttonLabel}
      </button>
    </div>
  );
}

/* ---------------- Grammar ---------------- */

function GrammarCard({
  point,
  progress,
  flipped,
  onFlip,
}: {
  point: GrammarPoint;
  progress: GrammarProgress | undefined;
  flipped: boolean;
  onFlip: () => void;
}) {
  return (
    <div className="flip-scene h-[300px]">
      <div className={`flip-inner ${flipped ? "flipped" : ""}`}>
        <div className="flip-face flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--dim)]">
            <span className="rounded-full bg-[var(--surface-alt)] px-2.5 py-1 font-semibold">
              {point.level} 语法
            </span>
            <span>{dueLabel(progress)}</span>
          </div>
          <button
            type="button"
            onClick={onFlip}
            aria-label={`语法 ${point.form}，点击翻面看意思和例句`}
            className="flex flex-1 flex-col items-center justify-center gap-3 px-1"
          >
            <span className="jp text-center text-4xl font-semibold leading-snug">
              {point.form}
            </span>
            <span className="text-sm text-[var(--dim)]">
              想一想意思和接续，点卡片翻面
            </span>
          </button>
          <SpeakButton
            text={point.example}
            label="听例句"
            ariaLabel="播放例句发音"
            className="mx-auto flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 font-semibold text-[var(--on-accent)]"
          />
        </div>

        <div className="flip-face flip-back flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[var(--dim)]">
            <span className="jp text-lg text-[var(--text)]">{point.form}</span>
            <span className="rounded-full bg-[var(--surface-alt)] px-2.5 py-1 font-semibold">
              {point.level}
            </span>
          </div>
          <button
            type="button"
            onClick={onFlip}
            aria-label="点击翻回正面"
            className="flex flex-1 flex-col items-center justify-center gap-2.5 px-1 text-center"
          >
            <span className="text-2xl font-bold leading-snug">{point.meaning}</span>
            <span className="rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm">
              接续：{point.connection}
            </span>
            <span className="block">
              <span className="jp block text-xl leading-relaxed">
                {point.example}
              </span>
              <span className="mt-1 block text-base text-[var(--dim)]">
                {point.exampleZh}
              </span>
            </span>
          </button>
          <SpeakButton
            text={point.example}
            label="听例句"
            ariaLabel="播放例句发音"
            className="mx-auto flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 font-semibold text-[var(--on-accent)]"
          />
        </div>
      </div>
    </div>
  );
}

function GrammarDeck({
  queue,
  grammarProgressMap,
  onGrade,
  doneTitle,
  doneText,
  onRestart,
  restartLabel,
}: {
  queue: GrammarPoint[];
  grammarProgressMap: Map<string, GrammarProgress>;
  onGrade: (point: GrammarPoint, g: Grade) => void;
  doneTitle: string;
  doneText: string;
  onRestart: () => void;
  restartLabel: string;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [counts, setCounts] = useState<Record<Grade, number>>({
    known: 0,
    fuzzy: 0,
    unknown: 0,
  });

  const point = queue[index];

  if (!point) {
    return (
      <div className="mt-6 rounded-3xl bg-[var(--surface)] p-8 text-center">
        <p className="jp text-5xl" aria-hidden>
          終
        </p>
        <h2 className="mt-3 text-xl font-bold">{doneTitle}</h2>
        <p className="mt-2 text-[var(--dim)]">{doneText}</p>
        {(counts.known > 0 || counts.fuzzy > 0 || counts.unknown > 0) && (
          <p className="mt-3 text-sm text-[var(--dim)]">
            本组：认识 {counts.known} · 模糊 {counts.fuzzy} · 不认识{" "}
            {counts.unknown}
          </p>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="mt-5 min-h-12 rounded-full bg-[var(--accent)] px-7 font-semibold text-[var(--on-accent)]"
        >
          {restartLabel}
        </button>
      </div>
    );
  }

  const advance = () => {
    setFlipped(false);
    setIndex((i) => i + 1);
  };

  return (
    <div className="mt-2">
      <div className="mb-1.5 flex items-center justify-between text-sm text-[var(--dim)]">
        <span>
          第 {index + 1} / {queue.length} 条
        </span>
        <span>
          认识 {counts.known} · 模糊 {counts.fuzzy} · 不认识 {counts.unknown}
        </span>
      </div>
      <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-alt)]">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all"
          style={{ width: `${(index / queue.length) * 100}%` }}
        />
      </div>
      <GrammarCard
        point={point}
        progress={grammarProgressMap.get(point.key)}
        flipped={flipped}
        onFlip={() => setFlipped((f) => !f)}
      />
      <GradeButtons
        flipped={flipped}
        onSkip={advance}
        onGrade={(g) => {
          onGrade(point, g);
          setCounts((c) => ({ ...c, [g]: c[g] + 1 }));
          advance();
        }}
      />
      <p className="text-center text-xs text-[var(--dim)]">
        「不认识」10 分钟后再复习，「模糊」明天，「认识」按间隔拉长
      </p>
    </div>
  );
}

type GrammarMode = "list" | "cards" | "quiz";

function GrammarSection({
  level,
  grammarProgressMap,
  onGrade,
  onNotice,
}: {
  level: Level;
  grammarProgressMap: Map<string, GrammarProgress>;
  onGrade: (point: GrammarPoint, g: Grade) => void;
  onNotice: (s: string) => void;
}) {
  const [mode, setMode] = useState<GrammarMode>("list");
  const [seed, setSeed] = useState(0);
  const points = GRAMMAR[level];
  const learned = points.filter((p) => grammarProgressMap.has(p.key)).length;
  const mastered = points.filter(
    (p) => grammarProgressMap.get(p.key)?.status === "mastered",
  ).length;

  const queue = useMemo(() => {
    void seed;
    const fresh = points.filter((p) => !grammarProgressMap.has(p.key));
    if (fresh.length > 0) return fresh.slice(0, 15);
    const learning = points.filter(
      (p) => grammarProgressMap.get(p.key)?.status !== "mastered",
    );
    if (learning.length > 0) return shuffle(learning).slice(0, 15);
    return shuffle(points).slice(0, 15);
    // Snapshot the batch when the deck (re)mounts or the user asks for more.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, seed]);

  return (
    <section aria-label={`${level} 语法`}>
      <h2 className="mt-3 text-base font-bold">
        {level} 语法 · 共 {points.length} 条
      </h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        已学 {learned} 条 · 已掌握 {mastered} 条
      </p>

      <div
        className="mt-3 flex rounded-full bg-[var(--surface-alt)] p-1"
        role="group"
        aria-label="选择语法学习方式"
      >
        {(
          [
            ["list", "语法列表"],
            ["cards", "卡片学习"],
            ["quiz", "填空测验"],
          ] as [GrammarMode, string][]
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-10 flex-1 rounded-full font-semibold transition-colors ${
              mode === m
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "text-[var(--dim)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "list" && (
        <GrammarList level={level} grammarProgressMap={grammarProgressMap} />
      )}
      {mode === "cards" && (
        <GrammarDeck
          key={seed}
          queue={queue}
          grammarProgressMap={grammarProgressMap}
          onGrade={onGrade}
          doneTitle="这一组语法学完了"
          doneText="评级已保存，到期后会出现在「复习」里。"
          onRestart={() => setSeed((s) => s + 1)}
          restartLabel="再来一组"
        />
      )}
      {mode === "quiz" && (
        <GrammarQuiz key={`gq-${level}`} level={level} onNotice={onNotice} />
      )}
    </section>
  );
}

function GrammarList({
  level,
  grammarProgressMap,
}: {
  level: Level;
  grammarProgressMap: Map<string, GrammarProgress>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const points = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GRAMMAR[level].filter((p) => {
      const prog = grammarProgressMap.get(p.key);
      if (filter === "new" && prog) return false;
      if (filter === "learning" && (!prog || prog.status !== "learning"))
        return false;
      if (filter === "mastered" && prog?.status !== "mastered") return false;
      if (!q) return true;
      return (
        p.form.toLowerCase().includes(q) ||
        p.meaning.toLowerCase().includes(q) ||
        p.example.includes(q)
      );
    });
  }, [level, query, filter, grammarProgressMap]);

  const filters: [ListFilter, string][] = [
    ["all", "全部"],
    ["new", "未学"],
    ["learning", "学习中"],
    ["mastered", "已掌握"],
  ];

  return (
    <div>
      <label className="mt-3 flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4">
        <Search size={20} className="shrink-0 text-[var(--dim)]" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜语法形式或中文意思"
          aria-label="搜索语法"
          className="min-h-12 w-full bg-transparent text-base outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label="清除搜索"
            onClick={() => setQuery("")}
            className="flex min-h-10 min-w-10 items-center justify-center text-[var(--dim)]"
          >
            <X size={18} aria-hidden />
          </button>
        )}
      </label>

      <div className="mt-3 flex gap-2" role="group" aria-label="按掌握程度筛选语法">
        {filters.map(([f, label]) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-10 flex-1 rounded-full text-sm font-semibold ${
              filter === f
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface-alt)] text-[var(--dim)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="mt-3 text-sm text-[var(--dim)]">
        找到 {points.length} 条，点开看接续和例句
      </p>

      <ul className="mt-2 divide-y divide-[var(--border)] rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
        {points.map((point) => {
          const prog = grammarProgressMap.get(point.key);
          const open = expanded === point.key;
          return (
            <li key={point.key}>
              <div className="flex items-center gap-2 px-4 py-2">
                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : point.key)}
                  aria-expanded={open}
                  aria-label={`${point.form}，${point.meaning}，${open ? "收起" : "展开"}详情`}
                  className="flex min-h-12 flex-1 items-center gap-3 text-left"
                >
                  <span className="flex-1">
                    <span className="jp block text-xl font-semibold">
                      {point.form}
                    </span>
                    <span className="block text-sm text-[var(--dim)]">
                      {point.meaning}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      prog?.status === "mastered"
                        ? "bg-[var(--matcha)] text-white"
                        : prog
                          ? "bg-[var(--surface-alt)] text-[var(--dim)]"
                          : "text-[var(--dim)]"
                    }`}
                  >
                    {dueLabel(prog)}
                  </span>
                </button>
                <SpeakButton
                  text={point.example}
                  ariaLabel={`播放 ${point.form} 例句发音`}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)]"
                />
              </div>
              {open && (
                <div className="px-4 pb-4">
                  <p className="text-sm">
                    <span className="font-semibold">接续：</span>
                    {point.connection}
                  </p>
                  <p className="jp mt-2 text-lg">{point.example}</p>
                  <p className="text-sm text-[var(--dim)]">{point.exampleZh}</p>
                  {prog && (
                    <p className="mt-1 text-xs text-[var(--dim)]">
                      测验答对 {prog.correct} 次 · 答错 {prog.wrong} 次 ·
                      已复习间隔 {prog.intervalDays} 天
                    </p>
                  )}
                  <SpeakButton
                    text={point.example}
                    label="听例句"
                    ariaLabel="播放例句发音"
                    iconSize={16}
                    className="mt-2 flex min-h-11 items-center gap-2 rounded-full bg-[var(--surface-alt)] px-4 text-sm font-semibold"
                  />
                </div>
              )}
            </li>
          );
        })}
        {points.length === 0 && (
          <li className="px-4 py-10 text-center text-[var(--dim)]">
            没有符合条件的语法，换个关键词试试。
          </li>
        )}
      </ul>
    </div>
  );
}

interface GrammarQuestion {
  point: GrammarPoint;
  options: string[];
}

function makeGrammarQuestion(level: Level): GrammarQuestion {
  const pool = GRAMMAR[level];
  const point = pool[Math.floor(Math.random() * pool.length)] ?? pool[0];
  if (!point) throw new Error("empty grammar");
  const distractors: string[] = [];
  for (const candidate of shuffle(pool)) {
    if (candidate.key === point.key) continue;
    if (candidate.quizAnswer === point.quizAnswer) continue;
    if (distractors.includes(candidate.quizAnswer)) continue;
    distractors.push(candidate.quizAnswer);
    if (distractors.length === 3) break;
  }
  return { point, options: shuffle([point.quizAnswer, ...distractors]) };
}

function GrammarQuiz({
  level,
  onNotice,
}: {
  level: Level;
  onNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState<GrammarQuestion>(() =>
    makeGrammarQuestion(level),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });

  const record = useMutation({
    mutationFn: (args: { point: GrammarPoint; correct: boolean }) =>
      api.recordGrammarQuiz({
        grammarKey: args.point.key,
        level: args.point.level,
        form: args.point.form,
        day: localDay(),
        correct: args.correct,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: () => onNotice("答题记录保存失败，请检查网络。"),
  });

  const next = () => {
    setPicked(null);
    setQuestion(makeGrammarQuestion(level));
  };

  const pick = (option: string) => {
    if (picked !== null) return;
    setPicked(option);
    const correct = option === question.point.quizAnswer;
    setScore((s) => ({ right: s.right + (correct ? 1 : 0), total: s.total + 1 }));
    record.mutate({ point: question.point, correct });
  };

  const answered = picked !== null;
  const wasRight = picked === question.point.quizAnswer;
  const [before = "", after = ""] = question.point.quizSentence.split("＿＿");

  return (
    <div>
      <p className="mt-3 text-right text-sm text-[var(--dim)]">
        本轮答对 {score.right} / {score.total}
      </p>
      <div className="mt-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center shadow-sm">
        <p className="text-sm text-[var(--dim)]">
          选出填入空缺的正确形式（{level}）
        </p>
        <p className="jp mt-3 text-2xl leading-relaxed">
          {before}
          <span
            className={`mx-1 inline-block min-w-16 border-b-4 px-1 font-bold ${
              answered
                ? wasRight
                  ? "border-[var(--matcha)] text-[var(--matcha)]"
                  : "border-[var(--shu)] text-[var(--shu)]"
                : "border-[var(--accent)]"
            }`}
          >
            {answered ? question.point.quizAnswer : "　"}
          </span>
          {after}
        </p>
        {answered && (
          <p className="mt-2 text-sm text-[var(--dim)]">
            {question.point.form}：{question.point.meaning}
          </p>
        )}
      </div>

      <div className="mt-3 grid gap-2">
        {question.options.map((option) => {
          const isAnswer = option === question.point.quizAnswer;
          const isPicked = option === picked;
          let style = "bg-[var(--surface)] border-[var(--border)]";
          if (answered && isAnswer)
            style = "bg-[var(--matcha)] border-[var(--matcha)] text-white";
          else if (answered && isPicked)
            style = "bg-[var(--shu)] border-[var(--shu)] text-white";
          else if (answered)
            style = "bg-[var(--surface)] border-[var(--border)] opacity-50";
          return (
            <button
              key={option}
              type="button"
              disabled={answered}
              onClick={() => pick(option)}
              aria-label={`选项：${option}`}
              className={`jp flex min-h-12 items-center justify-between rounded-2xl border px-5 text-left text-xl font-semibold ${style}`}
            >
              {option}
              {answered && isAnswer && <Check size={22} aria-hidden />}
              {answered && isPicked && !isAnswer && <X size={22} aria-hidden />}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="mt-4 rounded-2xl bg-[var(--surface-alt)] p-4">
          <p className="font-bold" role="status">
            {wasRight
              ? "答对了！"
              : `答错了，正确答案是「${question.point.quizAnswer}」。`}
          </p>
          <p className="mt-1 text-sm">
            <span className="font-semibold">接续：</span>
            {question.point.connection}
          </p>
          <p className="jp mt-1 text-lg">{question.point.example}</p>
          <p className="text-sm text-[var(--dim)]">
            {question.point.exampleZh}
          </p>
          <div className="mt-3 flex gap-2">
            <SpeakButton
              text={question.point.example}
              label="听例句"
              ariaLabel="播放例句发音"
              className="flex min-h-12 items-center gap-2 rounded-full bg-[var(--surface)] px-5 font-semibold"
            />
            <button
              type="button"
              onClick={next}
              className="min-h-12 flex-1 rounded-full bg-[var(--accent)] font-semibold text-[var(--on-accent)]"
            >
              下一题
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Quiz ---------------- */

type QuizType = "meaning" | "listening";

interface Question {
  word: Word;
  options: Word[];
}

function makeQuestion(level: Level, type: QuizType): Question {
  const pool = VOCAB[level];
  const word = pool[Math.floor(Math.random() * pool.length)] ?? pool[0];
  if (!word) throw new Error("empty vocab");
  const distractors: Word[] = [];
  for (const candidate of shuffle(pool)) {
    if (candidate.key === word.key) continue;
    if (type === "meaning" && candidate.meaning === word.meaning) continue;
    if (distractors.some((d) => d.meaning === candidate.meaning)) continue;
    distractors.push(candidate);
    if (distractors.length === 3) break;
  }
  return { word, options: shuffle([word, ...distractors]) };
}

function Quiz({ level, onNotice }: { level: Level; onNotice: (s: string) => void }) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<QuizType>("meaning");
  const [question, setQuestion] = useState<Question>(() => makeQuestion(level, "meaning"));
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });

  const record = useMutation({
    mutationFn: (args: { word: Word; correct: boolean }) =>
      api.recordQuiz({
        wordKey: args.word.key,
        level: args.word.level,
        word: args.word.word,
        day: localDay(),
        correct: args.correct,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: () => onNotice("答题记录保存失败，请检查网络。"),
  });

  const next = (t: QuizType) => {
    setPicked(null);
    setQuestion(makeQuestion(level, t));
  };

  const pick = (option: Word) => {
    if (picked !== null) return;
    setPicked(option.key);
    const correct = option.key === question.word.key;
    setScore((s) => ({ right: s.right + (correct ? 1 : 0), total: s.total + 1 }));
    record.mutate({ word: question.word, correct });
  };

  const answered = picked !== null;
  const wasRight = picked === question.word.key;

  return (
    <section aria-label={`${level} 选择题测验`}>
      <div className="mt-3 flex items-center justify-between">
        <h2 className="text-base font-bold">{level} 测验</h2>
        <p className="text-sm text-[var(--dim)]">
          本轮答对 {score.right} / {score.total}
        </p>
      </div>

      <div
        className="mt-3 flex rounded-full bg-[var(--surface-alt)] p-1"
        role="group"
        aria-label="选择题型"
      >
        {(
          [
            ["meaning", "看词选义"],
            ["listening", "听音选词"],
          ] as [QuizType, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => {
              setType(t);
              next(t);
            }}
            className={`min-h-10 flex-1 rounded-full font-semibold transition-colors ${
              type === t ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center shadow-sm">
        {type === "meaning" ? (
          <>
            <p className="jp text-5xl font-semibold leading-tight">{question.word.word}</p>
            <p className="jp mt-2 text-xl text-[var(--dim)]">{question.word.reading}</p>
            <SpeakButton
              text={question.word.reading}
              label="听发音"
              ariaLabel={`播放 ${question.word.word} 的发音`}
              className="mx-auto mt-3 flex min-h-11 items-center gap-2 rounded-full bg-[var(--surface-alt)] px-6 font-semibold"
            />
            <p className="mt-2 text-sm text-[var(--dim)]">这个词是什么意思？</p>
          </>
        ) : (
          <>
            <SpeakButton
              text={question.word.reading}
              ariaLabel="播放题目发音"
              iconSize={36}
              className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]"
            />
            <p className="mt-3 text-sm text-[var(--dim)]">
              点按钮听发音，选出听到的词（可重复播放）
            </p>
            {answered && (
              <p className="jp mt-2 text-2xl">
                {question.word.word}（{question.word.reading}）· {question.word.meaning}
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-3 grid gap-2">
        {question.options.map((option) => {
          const isAnswer = option.key === question.word.key;
          const isPicked = option.key === picked;
          let style = "bg-[var(--surface)] border-[var(--border)]";
          if (answered && isAnswer)
            style = "bg-[var(--matcha)] border-[var(--matcha)] text-white";
          else if (answered && isPicked)
            style = "bg-[var(--shu)] border-[var(--shu)] text-white";
          else if (answered) style = "bg-[var(--surface)] border-[var(--border)] opacity-50";
          return (
            <button
              key={option.key}
              type="button"
              disabled={answered}
              onClick={() => pick(option)}
              aria-label={
                type === "meaning"
                  ? `选项：${option.meaning}`
                  : `选项：${option.word}`
              }
              className={`flex min-h-12 items-center justify-between rounded-2xl border px-5 text-left text-lg font-semibold ${style}`}
            >
              <span className={type === "listening" ? "jp text-2xl" : ""}>
                {type === "meaning" ? option.meaning : option.word}
                {answered && type === "listening" && (
                  <span className="ml-2 text-base font-normal opacity-80">
                    {option.reading} · {option.meaning}
                  </span>
                )}
              </span>
              {answered && isAnswer && <Check size={22} aria-hidden />}
              {answered && isPicked && !isAnswer && <X size={22} aria-hidden />}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="mt-4 rounded-2xl bg-[var(--surface-alt)] p-4">
          <p className="font-bold" role="status">
            {wasRight ? "答对了！" : `答错了，正确答案是「${question.word.meaning}」。`}
          </p>
          <p className="jp mt-1 text-lg">{question.word.example}</p>
          <p className="text-sm text-[var(--dim)]">{question.word.exampleZh}</p>
          <button
            type="button"
            onClick={() => next(type)}
            className="mt-3 min-h-12 w-full rounded-full bg-[var(--accent)] font-semibold text-[var(--on-accent)]"
          >
            下一题
          </button>
        </div>
      )}
    </section>
  );
}

/* ---------------- Word list / search ---------------- */

type ListFilter = "all" | "new" | "learning" | "mastered";

function WordList({
  level,
  progressMap,
  onNotice,
}: {
  level: Level;
  progressMap: Map<string, Progress>;
  onNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const reset = useMutation({
    mutationFn: () => api.resetProgress({}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      setConfirmReset(false);
      onNotice("学习进度已清空，可以重新开始。");
    },
    onError: () => onNotice("清空失败，请检查网络后重试。"),
  });

  const words = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VOCAB[level].filter((w) => {
      const p = progressMap.get(w.key);
      if (filter === "new" && p) return false;
      if (filter === "learning" && (!p || p.status !== "learning")) return false;
      if (filter === "mastered" && p?.status !== "mastered") return false;
      if (!q) return true;
      return (
        w.word.includes(q) ||
        w.reading.includes(q) ||
        w.meaning.toLowerCase().includes(q)
      );
    });
  }, [level, query, filter, progressMap]);

  const filters: [ListFilter, string][] = [
    ["all", "全部"],
    ["new", "未学"],
    ["learning", "学习中"],
    ["mastered", "已掌握"],
  ];

  return (
    <section aria-label={`${level} 词库`}>
      <h2 className="mt-5 text-lg font-bold">
        {level} 词库 · 共 {VOCAB[level].length} 词
      </h2>

      <label className="mt-3 flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4">
        <Search size={20} className="shrink-0 text-[var(--dim)]" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜汉字、假名或中文释义"
          aria-label="搜索单词"
          className="min-h-12 w-full bg-transparent text-base outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label="清除搜索"
            onClick={() => setQuery("")}
            className="flex min-h-10 min-w-10 items-center justify-center text-[var(--dim)]"
          >
            <X size={18} aria-hidden />
          </button>
        )}
      </label>

      <div className="mt-3 flex gap-2" role="group" aria-label="按掌握程度筛选">
        {filters.map(([f, label]) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-10 flex-1 rounded-full text-sm font-semibold ${
              filter === f
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface-alt)] text-[var(--dim)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="mt-3 text-sm text-[var(--dim)]">找到 {words.length} 个词，点词条看例句</p>

      <ul className="mt-2 divide-y divide-[var(--border)] rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
        {words.map((word) => {
          const p = progressMap.get(word.key);
          const open = expanded === word.key;
          return (
            <li key={word.key}>
              <div className="flex items-center gap-2 px-4 py-2">
                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : word.key)}
                  aria-expanded={open}
                  aria-label={`${word.word}，${word.meaning}，${open ? "收起" : "展开"}例句`}
                  className="flex min-h-12 flex-1 items-center gap-3 text-left"
                >
                  <span className="jp min-w-20 text-2xl font-semibold">{word.word}</span>
                  <span className="flex-1">
                    <span className="jp block text-sm text-[var(--dim)]">{word.reading}</span>
                    <span className="block font-medium">
                      {word.meaning}
                      <span className="ml-2 text-xs font-normal text-[var(--dim)]">
                        {word.pos}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      p?.status === "mastered"
                        ? "bg-[var(--matcha)] text-white"
                        : p
                          ? "bg-[var(--surface-alt)] text-[var(--dim)]"
                          : "text-[var(--dim)]"
                    }`}
                  >
                    {dueLabel(p)}
                  </span>
                </button>
                <SpeakButton
                  text={word.reading}
                  ariaLabel={`播放 ${word.word} 的发音`}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)]"
                />
              </div>
              {open && (
                <div className="px-4 pb-4 pl-4">
                  <p className="jp text-lg">{word.example}</p>
                  <p className="text-sm text-[var(--dim)]">{word.exampleZh}</p>
                  {p && (
                    <p className="mt-1 text-xs text-[var(--dim)]">
                      测验答对 {p.correct} 次 · 答错 {p.wrong} 次 · 已复习间隔{" "}
                      {p.intervalDays} 天
                    </p>
                  )}
                  <SpeakButton
                    text={word.example}
                    label="听例句"
                    ariaLabel="播放例句发音"
                    iconSize={16}
                    className="mt-2 flex min-h-11 items-center gap-2 rounded-full bg-[var(--surface-alt)] px-4 text-sm font-semibold"
                  />
                </div>
              )}
            </li>
          );
        })}
        {words.length === 0 && (
          <li className="px-4 py-10 text-center text-[var(--dim)]">
            没有符合条件的词，换个关键词试试。
          </li>
        )}
      </ul>

      <div className="mt-8 rounded-3xl bg-[var(--surface)] p-5">
        <h3 className="font-bold">重新开始</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          清空全部单词与语法学习进度、复习安排和统计，从零开始。
        </p>
        {confirmReset ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => reset.mutate()}
              disabled={reset.isPending}
              className="min-h-12 flex-1 rounded-full bg-[var(--shu)] font-semibold text-white disabled:opacity-50"
            >
              {reset.isPending ? "清空中…" : "确认清空"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="min-h-12 flex-1 rounded-full bg-[var(--surface-alt)] font-semibold"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="mt-3 flex min-h-12 items-center gap-2 rounded-full bg-[var(--surface-alt)] px-5 font-semibold text-[var(--shu)]"
          >
            <RotateCcw size={18} aria-hidden /> 清空学习进度
          </button>
        )}
      </div>

      <p className="mt-6 flex items-center justify-center gap-1 text-center text-xs text-[var(--dim)]">
        <Shuffle size={14} aria-hidden />
        词库为 JLPT N5–N1 高频词精选，单词、例句和语法例句都带预录日语发音
      </p>
    </section>
  );
}
