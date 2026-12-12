/** JWT access-token secret. There is deliberately no fallback: a missing secret must not silently become a public one. */
export function getAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_ACCESS_SECRET is not set (or shorter than 16 chars). Add it to apps/api/.env');
  }
  return secret;
}
