// Standalone data layer for the GitHub export.
//
// The original app runs as a Muse Space: the client calls typed server
// actions (see server/src/actions.ts) backed by SQLite (server/src/schema.ts
// + drizzle/). That runtime SDK is not published on npm, so this export
// ships a drop-in replacement with the exact same interface and the exact
// same simplified SM-2 scheduling logic, persisted to localStorage instead.
// Swap this file for a fetch-based client if you deploy the server actions
// behind your own API.

import type { Level } from "./vocab";

export type Grade = "known" | "fuzzy" | "unknown";

export interface Progress {
  wordKey: string;
  level: Level;
  word: string;
  status: "learning" | "mastered";
  ease: number;
  intervalDays: number;
  repetitions: number;
  dueAt: string;
  lastGrade: Grade | null;
  correct: number;
  wrong: number;
}

export interface GrammarProgress {
  grammarKey: string;
  level: Level;
  form: string;
  status: "learning" | "mastered";
  ease: number;
  intervalDays: number;
  repetitions: number;
  dueAt: string;
  lastGrade: Grade | null;
  correct: number;
  wrong: number;
}

export interface Activity {
  day: string;
  reviews: number;
  learned: number;
  quiz: number;
}

export interface State {
  progress: Progress[];
  grammarProgress: GrammarProgress[];
  activity: Activity[];
}

/** Mirrors the original typed-RPC helper: ApiResponse<typeof api, "getState">. */
export type ApiResponse<T, K extends keyof T> = T[K] extends (
  ...args: never[]
) => Promise<infer R>
  ? R
  : never;

const STORAGE_KEY = "japanese-learning-app:v1";
const DAY_MS = 24 * 60 * 60 * 1000;

function load(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { progress: [], grammarProgress: [], activity: [] };
    const parsed = JSON.parse(raw) as Partial<State>;
    return {
      progress: parsed.progress ?? [],
      grammarProgress: parsed.grammarProgress ?? [],
      activity: parsed.activity ?? [],
    };
  } catch {
    return { progress: [], grammarProgress: [], activity: [] };
  }
}

function save(state: State): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

interface ScheduleState {
  ease: number;
  intervalDays: number;
  repetitions: number;
}

/** Simplified SM-2 step — identical to server/src/actions.ts. */
function nextSchedule(
  existing: ScheduleState | undefined,
  grade: Grade,
  now: Date,
): ScheduleState & { dueAt: Date; status: "learning" | "mastered" } {
  let ease = existing?.ease ?? 2.5;
  let repetitions = existing?.repetitions ?? 0;
  let intervalDays: number;

  if (grade === "unknown") {
    repetitions = 0;
    intervalDays = 0;
    ease = Math.max(1.3, ease - 0.2);
  } else if (grade === "fuzzy") {
    intervalDays =
      repetitions === 0
        ? 1
        : Math.max(1, Math.round((existing?.intervalDays ?? 1) * 1.2));
    ease = Math.max(1.3, ease - 0.05);
  } else {
    repetitions += 1;
    intervalDays =
      repetitions === 1
        ? 1
        : repetitions === 2
          ? 3
          : Math.min(
              180,
              Math.max(4, Math.round((existing?.intervalDays ?? 3) * ease)),
            );
    ease = Math.min(2.8, ease + 0.05);
  }

  const dueAt =
    intervalDays === 0
      ? new Date(now.getTime() + 10 * 60 * 1000)
      : new Date(now.getTime() + intervalDays * DAY_MS);
  return {
    ease,
    intervalDays,
    repetitions,
    dueAt,
    status: intervalDays >= 14 ? "mastered" : "learning",
  };
}

function bumpActivity(
  state: State,
  day: string,
  delta: { reviews?: number; learned?: number; quiz?: number },
): void {
  const existing = state.activity.find((a) => a.day === day);
  if (existing) {
    existing.reviews += delta.reviews ?? 0;
    existing.learned += delta.learned ?? 0;
    existing.quiz += delta.quiz ?? 0;
  } else {
    state.activity.push({
      day,
      reviews: delta.reviews ?? 0,
      learned: delta.learned ?? 0,
      quiz: delta.quiz ?? 0,
    });
    state.activity.sort((a, b) => a.day.localeCompare(b.day));
  }
}

interface WordRef {
  wordKey: string;
  level: Level;
  word: string;
  day: string;
}

interface GrammarRef {
  grammarKey: string;
  level: Level;
  form: string;
  day: string;
}

export const api = {
  async getState(_args: Record<string, never>): Promise<State> {
    return load();
  },

  async gradeWord(
    args: WordRef & { grade: Grade },
  ): Promise<{ progress: Progress }> {
    const state = load();
    const existing = state.progress.find((p) => p.wordKey === args.wordKey);
    const schedule = nextSchedule(existing, args.grade, new Date());
    const row: Progress = {
      wordKey: args.wordKey,
      level: args.level,
      word: args.word,
      status: schedule.status,
      ease: schedule.ease,
      intervalDays: schedule.intervalDays,
      repetitions: schedule.repetitions,
      dueAt: schedule.dueAt.toISOString(),
      lastGrade: args.grade,
      correct: existing?.correct ?? 0,
      wrong: existing?.wrong ?? 0,
    };
    if (existing) Object.assign(existing, row);
    else state.progress.push(row);
    bumpActivity(state, args.day, { reviews: 1, learned: existing ? 0 : 1 });
    save(state);
    return { progress: row };
  },

  async recordQuiz(
    args: WordRef & { correct: boolean },
  ): Promise<{ progress: Progress }> {
    const state = load();
    const existing = state.progress.find((p) => p.wordKey === args.wordKey);
    let row: Progress;
    if (existing) {
      existing.correct += args.correct ? 1 : 0;
      existing.wrong += args.correct ? 0 : 1;
      row = existing;
    } else {
      row = {
        wordKey: args.wordKey,
        level: args.level,
        word: args.word,
        status: "learning",
        ease: 2.5,
        intervalDays: 1,
        repetitions: 0,
        dueAt: new Date(Date.now() + DAY_MS).toISOString(),
        lastGrade: null,
        correct: args.correct ? 1 : 0,
        wrong: args.correct ? 0 : 1,
      };
      state.progress.push(row);
    }
    bumpActivity(state, args.day, { quiz: 1, learned: existing ? 0 : 1 });
    save(state);
    return { progress: row };
  },

  async gradeGrammar(
    args: GrammarRef & { grade: Grade },
  ): Promise<{ progress: GrammarProgress }> {
    const state = load();
    const existing = state.grammarProgress.find(
      (p) => p.grammarKey === args.grammarKey,
    );
    const schedule = nextSchedule(existing, args.grade, new Date());
    const row: GrammarProgress = {
      grammarKey: args.grammarKey,
      level: args.level,
      form: args.form,
      status: schedule.status,
      ease: schedule.ease,
      intervalDays: schedule.intervalDays,
      repetitions: schedule.repetitions,
      dueAt: schedule.dueAt.toISOString(),
      lastGrade: args.grade,
      correct: existing?.correct ?? 0,
      wrong: existing?.wrong ?? 0,
    };
    if (existing) Object.assign(existing, row);
    else state.grammarProgress.push(row);
    bumpActivity(state, args.day, { reviews: 1, learned: existing ? 0 : 1 });
    save(state);
    return { progress: row };
  },

  async recordGrammarQuiz(
    args: GrammarRef & { correct: boolean },
  ): Promise<{ progress: GrammarProgress }> {
    const state = load();
    const existing = state.grammarProgress.find(
      (p) => p.grammarKey === args.grammarKey,
    );
    let row: GrammarProgress;
    if (existing) {
      existing.correct += args.correct ? 1 : 0;
      existing.wrong += args.correct ? 0 : 1;
      row = existing;
    } else {
      row = {
        grammarKey: args.grammarKey,
        level: args.level,
        form: args.form,
        status: "learning",
        ease: 2.5,
        intervalDays: 1,
        repetitions: 0,
        dueAt: new Date(Date.now() + DAY_MS).toISOString(),
        lastGrade: null,
        correct: args.correct ? 1 : 0,
        wrong: args.correct ? 0 : 1,
      };
      state.grammarProgress.push(row);
    }
    bumpActivity(state, args.day, { quiz: 1, learned: existing ? 0 : 1 });
    save(state);
    return { progress: row };
  },

  async resetProgress(
    _args: Record<string, never>,
  ): Promise<{ ok: boolean }> {
    localStorage.removeItem(STORAGE_KEY);
    return { ok: true };
  },
};
