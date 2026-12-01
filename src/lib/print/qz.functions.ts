import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Public endpoint — the certificate is meant to be shipped to the browser
// so QZ Tray can validate signed requests against it.
export const getQzCert = createServerFn({ method: "GET" }).handler(async () => {
  const pem = process.env.QZ_CERT_PEM ?? null;
  return { cert: pem };
});

// Signs a QZ Tray request payload with the private key configured server-side.
// Returns a base64 SHA512-RSA signature. If no private key is configured,
// returns null so the client can decide to fall back to unsigned mode
// (which triggers a QZ Tray "untrusted" prompt on first use only).
export const signQzRequest = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ request: z.string() }).parse(input))
  .handler(async ({ data }) => {
    const keyPem = process.env.QZ_PRIVATE_KEY_PEM;
    if (!keyPem) return { signature: null as string | null };
    const { createSign } = await import("crypto");
    const signer = createSign("SHA512");
    signer.update(data.request);
    signer.end();
    const signature = signer.sign(keyPem).toString("base64");
    return { signature };
  });