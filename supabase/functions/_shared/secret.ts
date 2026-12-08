// the webhook secret check of the functions the database calls; it compares every byte, so the time it takes
// does not tell a caller how much of a guess was right
export const secretMatches = (given: string, expected: string): boolean => {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ (b[i] ?? 0);
  return diff === 0;
};
