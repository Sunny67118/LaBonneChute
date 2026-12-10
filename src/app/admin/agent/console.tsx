"use client";
import { useActionState } from "react";
import { Alert, Button, Field, Select, Textarea } from "@/components/ui";
import { agentConsole, type ConsoleState } from "@/app/actions/agent-admin";

/** Console de test (§ Q9) : profil simulé, rien n'est enregistré ni décompté. */
export function AgentConsole() {
  const [state, action, pending] = useActionState<ConsoleState, FormData>(agentConsole, { ok: false });
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <Field label="Question" htmlFor="agent-q"><Textarea id="agent-q" name="question" maxLength={1000} required className="min-h-16" /></Field>
        <div className="flex flex-col gap-2">
          <Field label="Profil simulé" htmlFor="agent-profile">
            <Select id="agent-profile" name="profile" defaultValue="anonyme">
              <option value="anonyme">Visiteur anonyme</option>
              <option value="vendeur_essentiel">Vendeur Essentiel (vendeur@demo)</option>
              <option value="acheteur">Acheteur (acheteur@demo)</option>
              <option value="connecte">Connecté (connecte@demo)</option>
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="faq" /> Forcer le mode simplifié (sans modèle)</label>
        </div>
      </div>
      <Button type="submit" disabled={pending} className="self-start">{pending ? "Chuti réfléchit…" : "Tester"}</Button>
      {state.message && <Alert tone="orange">{state.message}</Alert>}
      {state.ok && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-text-2">Mode : {state.mode}{state.tools?.length ? ` · outils : ${state.tools.join(", ")}` : ""}</p>
          <div className="whitespace-pre-wrap rounded-lg border border-line bg-bg-1 p-3">{state.text}</div>
          {state.cards && <pre className="max-h-72 overflow-auto rounded-lg border border-line bg-bg-1 p-3 text-xs">{state.cards}</pre>}
        </div>
      )}
    </form>
  );
}
