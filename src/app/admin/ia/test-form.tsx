"use client";
import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { aiTestAction, type AiTestState } from "@/app/actions/ai-admin";

export function AiTestForm() {
  const [state, action, pending] = useActionState<AiTestState, FormData>(aiTestAction, { ok: false });
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Photo de test" htmlFor="ai-photo"><Input id="ai-photo" name="photo" type="file" accept="image/*" required /></Field>
        <Field label="Précision (facultatif)" htmlFor="ai-ctx"><Input id="ai-ctx" name="context" maxLength={300} /></Field>
      </div>
      <Button type="submit" disabled={pending} className="self-start">{pending ? "Analyse en cours…" : "Lancer un test"}</Button>
      {state.message && <Alert tone={state.ok ? "info" : "orange"}>{state.message}</Alert>}
      {state.json && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-text-2">{state.provider} · {state.model ?? "—"} · {state.ms} ms</p>
          <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-bg-1 p-3 text-xs">{state.json}</pre>
        </div>
      )}
    </form>
  );
}
