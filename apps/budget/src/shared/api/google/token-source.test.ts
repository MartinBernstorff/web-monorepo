import { expect, test } from "vitest";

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
