/** An error whose message is safe to show to the user. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

/** Message for the user: the error's own if user-facing, otherwise generic. */
export function userMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  return error instanceof UserFacingError ? error.message : fallback;
}
