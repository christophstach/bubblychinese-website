import type { ApiEnv } from "./index";
import { digest } from "./limits";
import { decode, encode } from "./secrets";

type Peppers = Pick<ApiEnv, "PASSWORD_PEPPER" | "PASSWORD_PEPPER_PREVIOUS">;

const FORMAT = "pbkdf2-hmac";
// The free plan allows 10 ms of CPU per request, so a slower hash cannot run here.
// The pepper protects a stolen database. See the identity plan before changing this.
const ROUNDS = 20_000;

const bytes = (value: string) => new TextEncoder().encode(value);
const pepperId = async (pepper: string) => (await digest("pepper-id:" + pepper)).slice(0, 8);

async function derive(pepper: string, password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    bytes(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const stretched = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS },
    material,
    256,
  );
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  return { key, stretched };
}

export async function hashPassword(env: Peppers, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { key, stretched } = await derive(env.PASSWORD_PEPPER, password, salt);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, stretched));
  return [FORMAT, ROUNDS, await pepperId(env.PASSWORD_PEPPER), encode(salt), encode(mac)].join("$");
}

// "outdated" means correct, but stored with the previous pepper.
export async function verifyPassword(
  env: Peppers,
  password: string,
  hash: string,
): Promise<"valid" | "outdated" | "invalid"> {
  const [format, rounds, id, salt = "", mac = ""] = hash.split("$");
  if (format !== FORMAT || rounds !== String(ROUNDS)) return "invalid";
  const previous = env.PASSWORD_PEPPER_PREVIOUS;
  const current = id === (await pepperId(env.PASSWORD_PEPPER));
  if (!current && (previous === undefined || id !== (await pepperId(previous)))) return "invalid";
  const { key, stretched } = await derive(
    current ? env.PASSWORD_PEPPER : (previous ?? ""),
    password,
    decode(salt),
  );
  // This comparison takes the same time wherever the values differ.
  if (!(await crypto.subtle.verify("HMAC", key, decode(mac), stretched))) return "invalid";
  return current ? "valid" : "outdated";
}
