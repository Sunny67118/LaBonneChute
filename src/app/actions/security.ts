"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { createSession, hasRecentAuth, requireRecentAuth, requireUser, verifyPassword, hashPassword } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { audit, emailLayout, sendEmail } from "@/server/notify";
import { decrypt, encrypt } from "@/server/crypto";
import { assertStrongPassword } from "@/server/passwords";
import { rateLimit } from "@/server/rate-limit";
import { newTotpSecret, verifyTotp } from "@/lib/totp";
import { UserError } from "@/lib/errors";

const BACK = "/compte/securite";

/** Étape 1 : secret généré (chiffré), pas encore actif tant que le premier code n'est pas validé. */
export async function startTotpSetupAction() {
  const ctx = await requireUser();
  requireRecentAuth(ctx, BACK);
  const db = await getDb();
  await db.query("update users set totp_secret_enc = $2, totp_enabled = false where id = $1 and not totp_enabled", [ctx.user.id, encrypt(newTotpSecret())]);
  redirect(`${BACK}?totp=setup`);
}

export async function confirmTotpAction(fd: FormData) {
  const ctx = await requireUser();
  await runAction(`${BACK}?totp=setup`, async () => {
    if (!(await rateLimit(`totp-setup:${ctx.user.id}`, 10, 600))) throw new UserError("Trop de tentatives.");
    const db = await getDb();
    const u = await db.one<{ totp_secret_enc: string | null }>("select totp_secret_enc from users where id = $1", [ctx.user.id]);
    const step = u?.totp_secret_enc ? verifyTotp(decrypt(u.totp_secret_enc), str(fd, "code")) : null;
    if (step == null) throw new UserError("Code incorrect : vérifiez l'heure de votre téléphone et réessayez.");
    await db.query("update users set totp_enabled = true, totp_last_step = $2 where id = $1", [ctx.user.id, step]);
    await audit("auth.totp_enabled", { userId: ctx.user.id });
    await sendEmail(ctx.user.email, "Double authentification activée", emailLayout("Double authentification activée", "La connexion à votre compte demandera désormais un code de votre application d'authentification. Si vous n'êtes pas à l'origine de ce changement, contactez-nous immédiatement."));
    return withOk(BACK, "Double authentification activée.");
  });
}

export async function disableTotpAction() {
  const ctx = await requireUser();
  requireRecentAuth(ctx, BACK);
  await runAction(BACK, async () => {
    if (ctx.user.is_admin) throw new UserError("La double authentification est obligatoire pour les administrateurs.");
    const db = await getDb();
    await db.query("update users set totp_enabled = false, totp_secret_enc = null, totp_last_step = null where id = $1", [ctx.user.id]);
    await audit("auth.totp_disabled", { userId: ctx.user.id });
    return withOk(BACK, "Double authentification désactivée.");
  });
}

export async function changePasswordAction(fd: FormData) {
  const ctx = await requireUser();
  await runAction(BACK, async () => {
    if (!(await rateLimit(`pwd:${ctx.user.id}`, 6, 900))) throw new UserError("Trop de tentatives.");
    const db = await getDb();
    const u = await db.one<{ password_hash: string | null }>("select password_hash from users where id = $1", [ctx.user.id]);
    // Réauthentification : mot de passe actuel (ou session confirmée récemment pour un compte sans mot de passe).
    if (u?.password_hash ? !(await verifyPassword(str(fd, "current"), u.password_hash)) : !hasRecentAuth(ctx)) throw new UserError("Mot de passe actuel incorrect.");
    const next = str(fd, "password");
    if (next !== str(fd, "confirm")) throw new UserError("Les deux mots de passe ne correspondent pas.");
    await assertStrongPassword(next, ctx.user.email);
    await db.query("update users set password_hash = $2, password_changed_at = now() where id = $1", [ctx.user.id, await hashPassword(next)]);
    // Les autres sessions sont fermées ; celle-ci est renouvelée.
    await db.query("delete from sessions where user_id = $1", [ctx.user.id]);
    await createSession(ctx.user.id);
    await audit("auth.password_changed", { userId: ctx.user.id });
    await sendEmail(ctx.user.email, "Mot de passe modifié", emailLayout("Mot de passe modifié", "Le mot de passe de votre compte vient d'être changé et vos autres sessions ont été fermées. Si vous n'êtes pas à l'origine de ce changement, contactez-nous immédiatement."));
    return withOk(BACK, "Mot de passe modifié. Vos autres sessions ont été fermées.");
  });
}
