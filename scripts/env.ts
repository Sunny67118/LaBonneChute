/** Charge .env, .env.local… comme Next.js le fait, pour les scripts lancés hors de `next`. */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
