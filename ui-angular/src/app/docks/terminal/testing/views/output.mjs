const green = "\u001b[32m✓\u001b[0m";

export const OUTPUT = [
  "\u001b[36m~/projects/openclaw\u001b[0m main",
  "$ pnpm test src/cron",
  ` ${green} src/cron/schedule.test.ts (14 tests) 210ms`,
  ` ${green} src/cron/service.test.ts (31 tests) 1.2s`,
  "",
  "\u001b[1m Test Files\u001b[0m  2 passed (2)",
  "\u001b[1m      Tests\u001b[0m  45 passed (45)",
  "$ ",
].join("\r\n");
