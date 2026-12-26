import { RETURN_PATH_MAX_LENGTH, safeReturnPath } from "@bubblychinese/contracts/constants";
import { loginPath } from "@bubblychinese/portal-ui/navigation";
import { describe, expect, it } from "vitest";

describe("safeReturnPath", () => {
  it.each([
    ["/packages", "/packages"],
    ["/lessons", "/lessons"],
    ["/book?week=2", "/book?week=2"],
    ["/students/abc", "/students/abc"],
    ["/settings", "/settings"],
    ["/packages/extra?tab=1&sort=asc", "/packages/extra?tab=1&sort=asc"],
  ])("accepts same-origin portal path %s", (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected);
  });

  it.each<[string, string | null | undefined]>([
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["bare root", "/"],
    ["root with query", "/?a=1"],
    ["protocol-relative URL", "//evil.example"],
    ["backslash URL", "/\\evil.example"],
    ["absolute https URL", "https://evil.example"],
    ["hash fragment", "/packages#frag"],
    ["control character (newline)", "/packages\n"],
    ["encoded forward slash in path", "/%2f/evil"],
    ["encoded backslash in path", "/%5c/evil"],
    ["api root", "/api"],
    ["api subpath", "/api/v1/me"],
    ["dot-segment traversal to api", "/packages/../api/v1/me"],
    ["login entry", "/login"],
    ["login with query", "/login?next=/book"],
    ["login subpath", "/login/foo"],
    ["activate entry", "/activate"],
    ["recover entry", "/recover"],
    ["reset entry", "/reset"],
    ["dot-segment traversal to login", "/packages/../login"],
    ["dot-segment protocol-relative bypass", "/.//evil.example"],
    ["parent-segment protocol-relative bypass", "/..//evil.example"],
    ["subpath dot-segment protocol-relative bypass", "/packages/..//evil.example"],
    ["percent-encoded dot protocol-relative bypass", "/%2e//evil.example"],
    ["percent-encoded parent protocol-relative bypass", "/%2e%2e//evil.example"],
    ["parent-segment double-slash api bypass", "/..//api/v1/me"],
    ["parent-segment double-slash login bypass", "/..//login"],
    ["uppercase login entry", "/Login"],
    ["mixed-case activate entry", "/Activate"],
    ["uppercase api path", "/API/v1/me"],
    ["exceeds max length", "/" + "a".repeat(RETURN_PATH_MAX_LENGTH)],
    ["exceeds max length after percent-encoding", "/" + "中".repeat(100)],
  ])("rejects %s", (_label, input) => {
    expect(safeReturnPath(input)).toBeNull();
  });

  it("accepts a path at exact RETURN_PATH_MAX_LENGTH", () => {
    const exact = "/" + "a".repeat(RETURN_PATH_MAX_LENGTH - 1);
    expect(exact).toHaveLength(RETURN_PATH_MAX_LENGTH);
    expect(safeReturnPath(exact)).toBe(exact);
  });
});

describe("loginPath", () => {
  it.each([
    ["/", ""],
    ["/", "?a=1"],
    ["/login", ""],
    ["/login", "?next=/book"],
    ["/activate", ""],
    ["/recover", ""],
    ["/reset", ""],
    ["/api/v1/me", ""],
  ])("returns plain /login for %s%s", (pathname, search) => {
    expect(loginPath({ pathname, search })).toBe("/login");
  });

  it.each([
    ["/packages", "", "/login?next=%2Fpackages"],
    ["/packages", "?tab=1", "/login?next=%2Fpackages%3Ftab%3D1"],
    ["/students/s-1", "", "/login?next=%2Fstudents%2Fs-1"],
    ["/book", "?week=2", "/login?next=%2Fbook%3Fweek%3D2"],
  ])("preserves %s%s as encoded ?next=", (pathname, search, expected) => {
    expect(loginPath({ pathname, search })).toBe(expected);
  });
});
