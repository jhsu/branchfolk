type GoogleBindings = {
  GOOGLE_CLIENT_ID?: Pick<SecretsStoreSecret, "get">
  GOOGLE_CLIENT_SECRET?: Pick<SecretsStoreSecret, "get">
}

// Resolve on cold start so rotation takes effect on the next container.
// Only pass the two strings understood by the Blood server.
export async function googleEnv(bindings: GoogleBindings): Promise<Record<string, string>> {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = bindings
  if (!id && !secret) return {}
  const [clientId, clientSecret] = await Promise.all([id?.get(), secret?.get()])
  if (!clientId?.trim() || !clientSecret?.trim()) throw new Error("Incomplete Google OAuth configuration")
  return { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret }
}
