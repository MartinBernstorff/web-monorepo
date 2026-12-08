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

export type GoogleTokenSource = AccessTokenSource & {
  hasValidToken: () => boolean;
  signIn: () => Promise<AccessToken>;
};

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
    if (!parsed.success || parsed.data.expiresAt - EXPIRY_MARGIN_MS <= Date.now()) {
      return;
    }
    return parsed.data.token;
  }

  async function requestToken() {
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
          const expiresAt = Date.now() + Number(response.expires_in ?? 3600) * 1000;
          storage.setItem(storageKey, JSON.stringify({ token: token.data, expiresAt }));
          resolve(token.data);
        },
        error_callback: (error) => {
          reject(new Error(error.message ?? `Sign-in failed (${error.type})`));
        },
      });
      client.requestAccessToken({ prompt: "" });
    });
  }

  return {
    hasValidToken: () => storedToken() !== undefined,
    getAccessToken: () => {
      const token = storedToken();
      return token === undefined ? Promise.reject(new SignedOutError()) : Promise.resolve(token);
    },
    signIn: () => {
      pending ??= requestToken().finally(() => {
        pending = undefined;
      });
      return pending;
    },
    invalidate: () => {
      storage.removeItem(storageKey);
    },
  };
}
