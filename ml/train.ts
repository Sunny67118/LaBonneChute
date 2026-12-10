/**
 * Entraîne le modèle quantile (GBM) sur les séries synthétiques et l'écrit dans ml/out/model.json.
 * En production, l'entraînement se fait dans la tâche planifiée (src/server/flow-jobs.ts) sur les flux de la base.
 * Usage : npm run ml:train -- --seed 2026 --step 1
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { trainMl } from "../src/lib/forecast/ml";
import { arg, syntheticSeries } from "./common";

const series = syntheticSeries(Number(arg("seed", "2026")));
const t0 = Date.now();
const model = trainMl(series, `gbm-local-${new Date().toISOString().slice(0, 10)}`, { step: Number(arg("step", "1")) });
mkdirSync("ml/out", { recursive: true });
const json = JSON.stringify(model);
writeFileSync("ml/out/model.json", json);
console.log(`Modèle ${model.version} : ${model.trainedOn.flows} flux, ${model.trainedOn.rows} lignes, ${Date.now() - t0} ms, ${(json.length / 1024).toFixed(0)} Ko → ml/out/model.json`);
