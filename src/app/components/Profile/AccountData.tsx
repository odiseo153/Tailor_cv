"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { Download, Loader2, Trash2 } from "lucide-react";

import { useI18n } from "@/app/context/I18nContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/client/http";
import { ACCOUNT_EXPORT_URL, AccountApi } from "./AccountApi";

/** Download everything stored about the user, or delete the account for good. */
export default function AccountData() {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deleteAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await AccountApi.remove(password);
      await signOut({ callbackUrl: "/" });
    } catch (deleteError) {
      setError(errorMessage(deleteError));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium">{t("account.export.title")}</p>
          <p className="text-sm text-muted-foreground">{t("account.export.description")}</p>
        </div>
        <Button variant="outline" asChild className="shrink-0">
          <a href={ACCOUNT_EXPORT_URL} download>
            <Download className="h-4 w-4" />
            {t("account.export.button")}
          </a>
        </Button>
      </div>

      <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/40 p-5">
        <div>
          <p className="font-medium text-red-800">{t("account.delete.title")}</p>
          <p className="text-sm text-red-700/80">{t("account.delete.description")}</p>
        </div>
        {confirming ? (
          <form onSubmit={deleteAccount} className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t("account.delete.password")}
              aria-label={t("account.delete.password")}
              className="bg-white"
              autoFocus
            />
            <Button type="submit" variant="destructive" disabled={busy || !password} className="shrink-0">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {t("account.delete.confirm")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)} className="shrink-0">
              {t("applications.detail.cancel")}
            </Button>
          </form>
        ) : (
          <Button variant="destructive" onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" />
            {t("account.delete.button")}
          </Button>
        )}
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
      </div>
    </div>
  );
}
