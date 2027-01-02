"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  MAX_ADMIN_PASSWORD_LENGTH,
  clearAdminSessionCookie,
  getAdminPassword,
  setAdminSessionCookie,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { isAppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/security";

const LOGIN_RATE_LIMIT = {
  bucket: "admin-login",
  perIp: { limit: 10, windowMs: 5 * 60_000 },
  global: { limit: 100, windowMs: 5 * 60_000 },
};

interface LoginActionState {
  error: string | null;
}

/**
 * Connexion à l'administration par mot de passe unique.
 *
 * - limitation de débit par IP et globale (10 essais / 5 min par IP) ;
 * - comparaison à temps constant ;
 * - cookie de session httpOnly signé, valable 7 jours ;
 * - redirection vers /admin en cas de succès.
 */
export async function loginAction(
  _previousState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const password = getAdminPassword();
  if (!password) {
    return {
      error:
        "L'administration n'est pas encore activée : renseignez ATELIER29_ADMIN_PASSWORD dans l'environnement du serveur.",
    };
  }

  const requestHeaders = await headers();
  const request = new Request("http://localhost/admin", { headers: requestHeaders });
  try {
    enforceRateLimit(request, LOGIN_RATE_LIMIT);
  } catch (error) {
    if (isAppError(error)) return { error: error.message };
    throw error;
  }

  const raw = formData.get("password");
  if (typeof raw !== "string" || raw.length === 0) {
    return { error: "Saisissez le mot de passe pour accéder à l'administration." };
  }
  if (raw.length > MAX_ADMIN_PASSWORD_LENGTH) {
    return { error: "Mot de passe incorrect." };
  }
  if (!verifyAdminPassword(raw, password)) {
    return { error: "Mot de passe incorrect." };
  }

  await setAdminSessionCookie();
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  await clearAdminSessionCookie();
  redirect("/admin");
}
