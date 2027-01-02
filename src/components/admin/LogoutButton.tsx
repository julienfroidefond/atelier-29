"use client";

import { useFormStatus } from "react-dom";
import { Loader2, LogOut } from "lucide-react";
import { logoutAction } from "@/app/admin/actions";

function LogoutSubmit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-outline btn-sm">
      {pending ? (
        <>
          <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> Déconnexion…
        </>
      ) : (
        <>
          <LogOut aria-hidden className="h-3.5 w-3.5" /> Quitter
        </>
      )}
    </button>
  );
}

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <LogoutSubmit />
    </form>
  );
}
