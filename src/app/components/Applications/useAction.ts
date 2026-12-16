"use client";

import { useCallback, useState } from "react";
import { errorMessage } from "@/lib/client/http";

/**
 * Runs one async action at a time: marks it busy, clears and records the error.
 * Returns true when the action finished without throwing.
 */
export function useAction<K extends string>() {
  const [busy, setBusy] = useState<K | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (key: K, action: () => Promise<unknown>, errorPrefix?: string) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      return true;
    } catch (actionError) {
      setError(errorPrefix ? `${errorPrefix}: ${errorMessage(actionError)}` : errorMessage(actionError));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  return { busy, error, setError, run };
}
