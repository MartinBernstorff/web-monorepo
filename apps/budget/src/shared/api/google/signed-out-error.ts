export class SignedOutError extends Error {
  constructor() {
    super("Signed out of Google. Sign in to sync and save.");
    this.name = "SignedOutError";
  }
}
