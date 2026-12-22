export const encode = (bytes: Uint8Array) =>
  btoa(String.fromCodePoint(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
export const decode = (value: string) =>
  Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) =>
    Number(char.codePointAt(0)),
  );

export const randomToken = () => encode(crypto.getRandomValues(new Uint8Array(32)));

async function keyFrom(secret: string) {
  const material = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt", "decrypt"]);
}

// The context ties a ciphertext to one row, so it cannot be moved to another delivery.
export async function seal(secret: string, context: string, value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(context) },
    await keyFrom(secret),
    new TextEncoder().encode(value),
  );
  return encode(iv) + "." + encode(new Uint8Array(sealed));
}

export async function unseal(secret: string, context: string, sealed: string): Promise<string> {
  const [iv = "", body = ""] = sealed.split(".");
  const opened = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(iv), additionalData: new TextEncoder().encode(context) },
    await keyFrom(secret),
    decode(body),
  );
  return new TextDecoder().decode(opened);
}
