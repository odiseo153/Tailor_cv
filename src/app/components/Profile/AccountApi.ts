import { requestJson } from "@/lib/client/http";

export const ACCOUNT_EXPORT_URL = "/api/account/export";

/** The user's own data: export (a plain download link) and permanent deletion. */
export class AccountApi {
  static remove(password: string) {
    return requestJson("/api/account", { method: "DELETE", body: { password } });
  }
}
