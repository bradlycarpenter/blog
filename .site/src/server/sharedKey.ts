import { Hex } from "effect/encoding"

export const sharedKey = async (token: string): Promise<string> =>
  Hex.encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`shared-content:${token}`))))
