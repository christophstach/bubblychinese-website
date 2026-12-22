import { expect, test } from "vitest";
import { hashPassword, verifyPassword } from "../src/passwords";

const current = { PASSWORD_PEPPER: "current-pepper-current-pepper-xx" };
const password = "correct horse battery";

test("a password verifies only with itself and the same pepper", async () => {
  const hash = await hashPassword(current, password);
  expect(await verifyPassword(current, password, hash)).toBe("valid");
  expect(await verifyPassword(current, password + "!", hash)).toBe("invalid");
  expect(await verifyPassword({ PASSWORD_PEPPER: "stolen-database-only" }, password, hash)).toBe(
    "invalid",
  );
});

test("equal passwords are stored differently", async () => {
  const [first, second] = await Promise.all([
    hashPassword(current, password),
    hashPassword(current, password),
  ]);
  expect(first).not.toBe(second);
  expect(first).not.toContain(current.PASSWORD_PEPPER);
});

test("equivalent keyboard input for one password matches", async () => {
  const hash = await hashPassword(current, "caf\u00E9 caf\u00E9 caf\u00E9");
  expect(await verifyPassword(current, "cafe\u0301 cafe\u0301 cafe\u0301", hash)).toBe("valid");
});

test("the previous pepper still works and asks for a new hash", async () => {
  const hash = await hashPassword(current, password);
  const rotated = {
    PASSWORD_PEPPER: "next-pepper",
    PASSWORD_PEPPER_PREVIOUS: current.PASSWORD_PEPPER,
  };
  expect(await verifyPassword(rotated, password, hash)).toBe("outdated");
  expect(await verifyPassword(rotated, "wrong password", hash)).toBe("invalid");
});

test("damaged stored values never match", async () => {
  for (const hash of ["", "x", "a$b$c$d$e", "pbkdf2$0$x$y$z"])
    // Each value is an independent case.
    // oxlint-disable-next-line no-await-in-loop
    expect(await verifyPassword(current, password, hash)).toBe("invalid");
});
