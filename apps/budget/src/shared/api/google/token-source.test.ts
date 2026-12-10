import { expect, onTestFinished, test } from "vitest";

import { SignedOutError } from "./signed-out-error.ts";
import { GoogleClientIdSchema, createGoogleTokenSource } from "./token-source.ts";

test("a corrupt stored token reads as signed out", () => {
  const tokens = createGoogleTokenSource({
    clientId: GoogleClientIdSchema.parse("client"),
    storage: { getItem: () => "{not json", setItem: () => {}, removeItem: () => {} },
  });

  expect(tokens.hasValidToken()).toBe(false);
});

test("without a stored token, requests fail fast instead of opening the sign-in popup", async () => {
  const tokens = createGoogleTokenSource({
    clientId: GoogleClientIdSchema.parse("client"),
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  });

  await expect(tokens.getAccessToken()).rejects.toBeInstanceOf(SignedOutError);
  expect(document.querySelector("script")).toBeNull();
});

function fakeGoogle(
  respond: (callbacks: {
    callback: (response: { access_token?: string; scope?: string }) => void;
    error_callback?: (error: { type: string }) => void;
  }) => void,
) {
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (config) => ({
          requestAccessToken: () => {
            respond(config);
          },
        }),
        revoke: (_token, done) => {
          done();
        },
      },
    },
  };
  onTestFinished(() => {
    delete window.google;
  });
}

function signIn() {
  const tokens = createGoogleTokenSource({
    clientId: GoogleClientIdSchema.parse("client"),
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  });
  return tokens.signIn();
}

test("a sign-in that doesn't grant Sheets access fails instead of storing a useless token", async () => {
  fakeGoogle(({ callback }) => {
    callback({ access_token: "token", scope: "email" });
  });

  await expect(signIn()).rejects.toThrow("Google Sheets access wasn’t granted");
});

test("closing the sign-in popup leaves the app signed out rather than failed", async () => {
  fakeGoogle(({ error_callback }) => {
    error_callback?.({ type: "popup_closed" });
  });

  await expect(signIn()).rejects.toBeInstanceOf(SignedOutError);
});
