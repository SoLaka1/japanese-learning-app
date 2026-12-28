import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One row per word the user has studied or answered in a quiz.
// word_key is `${level}:${word}` — the vocabulary itself ships in the client.
export const progress = sqliteTable("progress", {
  wordKey: text("word_key").primaryKey(),
  level: text("level", { enum: ["N5", "N4", "N3", "N2", "N1"] }).notNull(),
  word: text("word").notNull(),
  status: text("status", { enum: ["learning", "mastered"] })
    .notNull()
    .default("learning"),
  ease: real("ease").notNull().default(2.5),
  intervalDays: real("interval_days").notNull().default(0),
  repetitions: integer("repetitions").notNull().default(0),
  dueAt: integer("due_at", { mode: "timestamp_ms" }).notNull(),
  lastGrade: text("last_grade", { enum: ["known", "fuzzy", "unknown"] }),
  correct: integer("correct").notNull().default(0),
  wrong: integer("wrong").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One row per grammar point the user has studied or answered in a quiz.
// grammar_key is `${level}:${form}` — the grammar itself ships in the client.
export const grammarProgress = sqliteTable("grammar_progress", {
  grammarKey: text("grammar_key").primaryKey(),
  level: text("level", { enum: ["N5", "N4", "N3", "N2", "N1"] }).notNull(),
  form: text("form").notNull(),
  status: text("status", { enum: ["learning", "mastered"] })
    .notNull()
    .default("learning"),
  ease: real("ease").notNull().default(2.5),
  intervalDays: real("interval_days").notNull().default(0),
  repetitions: integer("repetitions").notNull().default(0),
  dueAt: integer("due_at", { mode: "timestamp_ms" }).notNull(),
  lastGrade: text("last_grade", { enum: ["known", "fuzzy", "unknown"] }),
  correct: integer("correct").notNull().default(0),
  wrong: integer("wrong").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One row per local calendar day the user studied; drives streaks and
// the "today" counters.
export const activity = sqliteTable("activity", {
  day: text("day").primaryKey(),
  reviews: integer("reviews").notNull().default(0),
  learned: integer("learned").notNull().default(0),
  quiz: integer("quiz").notNull().default(0),
});
