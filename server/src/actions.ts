import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;

const levelEnum = z.enum(["N5", "N4", "N3", "N2", "N1"]);
const gradeEnum = z.enum(["known", "fuzzy", "unknown"]);
type Grade = z.infer<typeof gradeEnum>;

const progressRow = z.object({
  wordKey: z.string(),
  level: levelEnum,
  word: z.string(),
  status: z.enum(["learning", "mastered"]),
  ease: z.number(),
  intervalDays: z.number(),
  repetitions: z.number(),
  dueAt: z.string(),
  lastGrade: gradeEnum.nullable(),
  correct: z.number(),
  wrong: z.number(),
});

const grammarProgressRow = z.object({
  grammarKey: z.string(),
  level: levelEnum,
  form: z.string(),
  status: z.enum(["learning", "mastered"]),
  ease: z.number(),
  intervalDays: z.number(),
  repetitions: z.number(),
  dueAt: z.string(),
  lastGrade: gradeEnum.nullable(),
  correct: z.number(),
  wrong: z.number(),
});

type ProgressRow = typeof schema.progress.$inferSelect;
type GrammarProgressRow = typeof schema.grammarProgress.$inferSelect;

function toClient(row: ProgressRow): z.infer<typeof progressRow> {
  return {
    wordKey: row.wordKey,
    level: row.level,
    word: row.word,
    status: row.status,
    ease: row.ease,
    intervalDays: row.intervalDays,
    repetitions: row.repetitions,
    dueAt: row.dueAt.toISOString(),
    lastGrade: row.lastGrade,
    correct: row.correct,
    wrong: row.wrong,
  };
}

function grammarToClient(
  row: GrammarProgressRow,
): z.infer<typeof grammarProgressRow> {
  return {
    grammarKey: row.grammarKey,
    level: row.level,
    form: row.form,
    status: row.status,
    ease: row.ease,
    intervalDays: row.intervalDays,
    repetitions: row.repetitions,
    dueAt: row.dueAt.toISOString(),
    lastGrade: row.lastGrade,
    correct: row.correct,
    wrong: row.wrong,
  };
}

const wordRef = {
  wordKey: z.string().min(3).max(40),
  level: levelEnum,
  word: z.string().min(1).max(20),
  // The client's local calendar day (YYYY-MM-DD), so streaks follow the
  // user's timezone rather than the server's.
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
};

const grammarRef = {
  grammarKey: z.string().min(3).max(60),
  level: levelEnum,
  form: z.string().min(1).max(40),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
};

interface ScheduleState {
  ease: number;
  intervalDays: number;
  repetitions: number;
}

/** Simplified SM-2 step shared by word and grammar grading. */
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

async function bumpActivity(
  ctx: Ctx,
  day: string,
  delta: { reviews?: number; learned?: number; quiz?: number },
) {
  const db = ctx.db<typeof schema>();
  const existing = await db
    .select()
    .from(schema.activity)
    .where(eq(schema.activity.day, day))
    .get();
  if (existing) {
    await db
      .update(schema.activity)
      .set({
        reviews: existing.reviews + (delta.reviews ?? 0),
        learned: existing.learned + (delta.learned ?? 0),
        quiz: existing.quiz + (delta.quiz ?? 0),
      })
      .where(eq(schema.activity.day, day));
  } else {
    await db.insert(schema.activity).values({
      day,
      reviews: delta.reviews ?? 0,
      learned: delta.learned ?? 0,
      quiz: delta.quiz ?? 0,
    });
  }
}

export const Actions = {
  getState: defineAction({
    description:
      "Returns all saved word and grammar progress (mastery, SM-2 schedule, quiz counts) and per-day study activity for stats and streaks.",
    request: z.object({}),
    response: z.object({
      progress: z.array(progressRow),
      grammarProgress: z.array(grammarProgressRow),
      activity: z.array(
        z.object({
          day: z.string(),
          reviews: z.number(),
          learned: z.number(),
          quiz: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const progress = await db.select().from(schema.progress);
      const grammarProgress = await db.select().from(schema.grammarProgress);
      const activity = await db
        .select()
        .from(schema.activity)
        .orderBy(asc(schema.activity.day));
      return {
        progress: progress.map(toClient),
        grammarProgress: grammarProgress.map(grammarToClient),
        activity,
      };
    },
  }),

  gradeWord: defineAction({
    description:
      "Records a flashcard grade (known / fuzzy / unknown) for one word, updates its simplified SM-2 schedule and due date, and counts it toward today's activity.",
    request: z.object({
      ...wordRef,
      grade: gradeEnum,
    }),
    response: z.object({ progress: progressRow }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const existing = await db
        .select()
        .from(schema.progress)
        .where(eq(schema.progress.wordKey, args.wordKey))
        .get();

      const schedule = nextSchedule(existing, args.grade, now);
      const values = {
        wordKey: args.wordKey,
        level: args.level,
        word: args.word,
        status: schedule.status,
        ease: schedule.ease,
        intervalDays: schedule.intervalDays,
        repetitions: schedule.repetitions,
        dueAt: schedule.dueAt,
        lastGrade: args.grade,
        correct: existing?.correct ?? 0,
        wrong: existing?.wrong ?? 0,
        updatedAt: now,
      };

      let saved: ProgressRow;
      if (existing) {
        const [row] = await db
          .update(schema.progress)
          .set(values)
          .where(eq(schema.progress.wordKey, args.wordKey))
          .returning();
        if (!row) throw new Error("gradeWord: update returned no rows");
        saved = row;
      } else {
        const [row] = await db.insert(schema.progress).values(values).returning();
        if (!row) throw new Error("gradeWord: insert returned no rows");
        saved = row;
      }

      await bumpActivity(ctx, args.day, {
        reviews: 1,
        learned: existing ? 0 : 1,
      });
      ctx.invalidateQueries();
      return { progress: toClient(saved) };
    },
  }),

  recordQuiz: defineAction({
    description:
      "Records one word quiz answer (correct or wrong) and counts it toward today's activity.",
    request: z.object({ ...wordRef, correct: z.boolean() }),
    response: z.object({ progress: progressRow }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const existing = await db
        .select()
        .from(schema.progress)
        .where(eq(schema.progress.wordKey, args.wordKey))
        .get();

      let saved: ProgressRow;
      if (existing) {
        const [row] = await db
          .update(schema.progress)
          .set({
            correct: existing.correct + (args.correct ? 1 : 0),
            wrong: existing.wrong + (args.correct ? 0 : 1),
            updatedAt: now,
          })
          .where(eq(schema.progress.wordKey, args.wordKey))
          .returning();
        if (!row) throw new Error("recordQuiz: update returned no rows");
        saved = row;
      } else {
        const [row] = await db
          .insert(schema.progress)
          .values({
            wordKey: args.wordKey,
            level: args.level,
            word: args.word,
            status: "learning",
            ease: 2.5,
            intervalDays: 1,
            repetitions: 0,
            dueAt: new Date(now.getTime() + DAY_MS),
            lastGrade: null,
            correct: args.correct ? 1 : 0,
            wrong: args.correct ? 0 : 1,
            updatedAt: now,
          })
          .returning();
        if (!row) throw new Error("recordQuiz: insert returned no rows");
        saved = row;
      }

      await bumpActivity(ctx, args.day, {
        quiz: 1,
        learned: existing ? 0 : 1,
      });
      ctx.invalidateQueries();
      return { progress: toClient(saved) };
    },
  }),

  gradeGrammar: defineAction({
    description:
      "Records a flashcard grade (known / fuzzy / unknown) for one grammar point, updates its simplified SM-2 schedule and due date, and counts it toward today's activity.",
    request: z.object({
      ...grammarRef,
      grade: gradeEnum,
    }),
    response: z.object({ progress: grammarProgressRow }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const existing = await db
        .select()
        .from(schema.grammarProgress)
        .where(eq(schema.grammarProgress.grammarKey, args.grammarKey))
        .get();

      const schedule = nextSchedule(existing, args.grade, now);
      const values = {
        grammarKey: args.grammarKey,
        level: args.level,
        form: args.form,
        status: schedule.status,
        ease: schedule.ease,
        intervalDays: schedule.intervalDays,
        repetitions: schedule.repetitions,
        dueAt: schedule.dueAt,
        lastGrade: args.grade,
        correct: existing?.correct ?? 0,
        wrong: existing?.wrong ?? 0,
        updatedAt: now,
      };

      let saved: GrammarProgressRow;
      if (existing) {
        const [row] = await db
          .update(schema.grammarProgress)
          .set(values)
          .where(eq(schema.grammarProgress.grammarKey, args.grammarKey))
          .returning();
        if (!row) throw new Error("gradeGrammar: update returned no rows");
        saved = row;
      } else {
        const [row] = await db
          .insert(schema.grammarProgress)
          .values(values)
          .returning();
        if (!row) throw new Error("gradeGrammar: insert returned no rows");
        saved = row;
      }

      await bumpActivity(ctx, args.day, {
        reviews: 1,
        learned: existing ? 0 : 1,
      });
      ctx.invalidateQueries();
      return { progress: grammarToClient(saved) };
    },
  }),

  recordGrammarQuiz: defineAction({
    description:
      "Records one grammar quiz answer (correct or wrong) and counts it toward today's activity.",
    request: z.object({ ...grammarRef, correct: z.boolean() }),
    response: z.object({ progress: grammarProgressRow }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const existing = await db
        .select()
        .from(schema.grammarProgress)
        .where(eq(schema.grammarProgress.grammarKey, args.grammarKey))
        .get();

      let saved: GrammarProgressRow;
      if (existing) {
        const [row] = await db
          .update(schema.grammarProgress)
          .set({
            correct: existing.correct + (args.correct ? 1 : 0),
            wrong: existing.wrong + (args.correct ? 0 : 1),
            updatedAt: now,
          })
          .where(eq(schema.grammarProgress.grammarKey, args.grammarKey))
          .returning();
        if (!row) throw new Error("recordGrammarQuiz: update returned no rows");
        saved = row;
      } else {
        const [row] = await db
          .insert(schema.grammarProgress)
          .values({
            grammarKey: args.grammarKey,
            level: args.level,
            form: args.form,
            status: "learning",
            ease: 2.5,
            intervalDays: 1,
            repetitions: 0,
            dueAt: new Date(now.getTime() + DAY_MS),
            lastGrade: null,
            correct: args.correct ? 1 : 0,
            wrong: args.correct ? 0 : 1,
            updatedAt: now,
          })
          .returning();
        if (!row) throw new Error("recordGrammarQuiz: insert returned no rows");
        saved = row;
      }

      await bumpActivity(ctx, args.day, {
        quiz: 1,
        learned: existing ? 0 : 1,
      });
      ctx.invalidateQueries();
      return { progress: grammarToClient(saved) };
    },
  }),

  resetProgress: defineAction({
    description:
      "Deletes all saved word progress, grammar progress and study activity, starting over.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.batch([
        db.delete(schema.progress),
        db.delete(schema.grammarProgress),
        db.delete(schema.activity),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
