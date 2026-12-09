/** Lance les tâches planifiées une fois (équivalent de l'appel Vercel Cron à /api/cron). */
import "./env";
import { runCron } from "../src/server/cron";
runCron().then((r) => {
  console.log(r);
  process.exit(0);
});
