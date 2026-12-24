import { Refused, Unreachable } from "@/shared/api";

const REASONS: Record<string, string> = {
  "head-only": "Это может сделать только глава семьи",
  "hand-over-first": "Сначала передайте роль главы",
  "not-found": "Этого уже нет в семье. Откройте экран заново",
};

/** Explains to a person why the server did not do what they asked. */
export function explain(error: unknown): string {
  if (error instanceof Unreachable) return "Для этого нужен интернет";
  if (error instanceof Refused) return REASONS[error.reason] ?? "Не получилось. Попробуйте ещё раз";
  throw error;
}
