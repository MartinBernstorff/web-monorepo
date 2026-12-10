import { z } from "zod";

import { parseJson } from "../../lib/json.ts";
import { AccessTokenSchema } from "./sheets-client.ts";
import { SignedOutError } from "./signed-out-error.ts";
import type { AccessToken, AccessTokenSource } from "./sheets-client.ts";

export const GoogleClientIdSchema = z.string().trim().min(1).brand<"GoogleClientId">();
export type GoogleClientId = z.infer<typeof GoogleClientIdSchema>;

export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

type TokenResponse = {
  access_token?: string;
  scope?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
};

type GoogleIdentityServices = {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback?: (error: { type: string; message?: string }) => void;
      }) => { requestAccessToken: (overrides?: { prompt?: string }) => void };
      revoke: (token: string, done: () => void) => void;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleIdentityServices;
  }
}

const StoredTokenSchema = z.object({ token: AccessTokenSchema, expiresAt: z.number() });
const EXPIRY_MARGIN_MS = 60_000;
const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";

let gisScript: Promise<GoogleIdentityServices> | undefined;

function loadGoogleIdentityServices() {
  if (window.google !== undefined) {
    return Promise.resolve(window.google);
  }
  gisScript ??= new Promise<GoogleIdentityServices>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.addEventListener("load", () => {
      if (window.google === undefined) {
        reject(new Error("Google Identity Services did not load"));
      } else {
        resolve(window.google);
      }
    });
    script.addEventListener("error", () => {
      gisScript = undefined;
      reject(new Error("Could not load Google Identity Services"));
    });
    document.head.append(script);
  });
  return gisScript;
}

async function revoke(token: AccessToken) {
  const gis = await loadGoogleIdentityServices();
  await new Promise<void>((resolve) => {
    gis.accounts.oauth2.revoke(token, resolve);
  });
}

export type AccountChoice = "same-account" | "choose-account";

export type GoogleTokenSource = AccessTokenSource & {
  hasValidToken: () => boolean;
  signIn: (account?: AccountChoice) => Promise<AccessToken>;
  signOut: () => Promise<void>;
};

const PROMPTS = { "same-account": "", "choose-account": "select_account" } as const;
const POPUP_DISMISSED = new Set(["popup_closed", "popup_failed_to_open"]);

export function createGoogleTokenSource({
  clientId,
  storage = window.sessionStorage,
  storageKey = "budget:google-token",
}: {
  clientId: GoogleClientId;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  storageKey?: string;
}): GoogleTokenSource {
  let pending: Promise<AccessToken> | undefined;

  function storedToken() {
    const parsed = StoredTokenSchema.safeParse(parseJson(storage.getItem(storageKey)));
    return parsed.success ? parsed.data : undefined;
  }

  function validToken() {
    const stored = storedToken();
    if (stored === undefined || stored.expiresAt - EXPIRY_MARGIN_MS <= Date.now()) {
      return;
    }
    return stored.token;
  }

  async function requestToken(account: AccountChoice) {
    const gis = await loadGoogleIdentityServices();
    return new Promise<AccessToken>((resolve, reject) => {
      const client = gis.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SHEETS_SCOPE,
        callback: (response) => {
          const token = AccessTokenSchema.safeParse(response.access_token);
          if (!token.success) {
            reject(new Error(response.error_description ?? response.error ?? "Sign-in failed"));
            return;
          }
          if (!(response.scope ?? "").split(" ").includes(SHEETS_SCOPE)) {
            reject(
              new Error(
                "Google Sheets access wasn’t granted. Sign in again and allow access to your spreadsheets.",
              ),
            );
            return;
          }
          const expiresAt = Date.now() + Number(response.expires_in ?? 3600) * 1000;
          storage.setItem(storageKey, JSON.stringify({ token: token.data, expiresAt }));
          resolve(token.data);
        },
        error_callback: (error) => {
          reject(
            POPUP_DISMISSED.has(error.type)
              ? new SignedOutError()
              : new Error(error.message ?? `Sign-in failed (${error.type})`),
          );
        },
      });
      client.requestAccessToken({ prompt: PROMPTS[account] });
    });
  }

  return {
    hasValidToken: () => validToken() !== undefined,
    getAccessToken: () => {
      const token = validToken();
      return token === undefined ? Promise.reject(new SignedOutError()) : Promise.resolve(token);
    },
    signIn: (account = "same-account") => {
      pending ??= requestToken(account).finally(() => {
        pending = undefined;
      });
      return pending;
    },
    signOut: async () => {
      const stored = storedToken();
      storage.removeItem(storageKey);
      if (stored !== undefined) {
        await revoke(stored.token).catch(() => {});
      }
    },
    invalidate: () => {
      storage.removeItem(storageKey);
    },
  };
}
