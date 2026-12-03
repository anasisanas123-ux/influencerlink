/** An error whose message is safe and useful to show to the user. */
export class UserError extends Error {}

export function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new UserError(message);
}
