import {
  formatDateMMDDYYYY,
  parseMMDDYYYY,
  getTimeBasedGreeting,
} from "../src/utils/date";
import { generateAssetCode, isValidAssetCodeFormat } from "../src/utils/qr";
import { isValidEmail, isRequired } from "../src/utils/validators";
import { getFirebaseLoginError } from "../src/utils/firebaseErrors";

describe("date utils", () => {
  it("formats dates as zero-padded MM/DD/YYYY", () => {
    expect(formatDateMMDDYYYY(new Date(2026, 0, 5))).toBe("01/05/2026");
    expect(formatDateMMDDYYYY(new Date(2026, 11, 31))).toBe("12/31/2026");
  });

  it("parses valid MM/DD/YYYY strings", () => {
    const d = parseMMDDYYYY("03/14/2025");
    expect(d).not.toBeNull();
    expect([d!.getFullYear(), d!.getMonth(), d!.getDate()]).toEqual([
      2025, 2, 14,
    ]);
  });

  it("round-trips format → parse", () => {
    const original = new Date(2024, 1, 29); // leap day
    const parsed = parseMMDDYYYY(formatDateMMDDYYYY(original));
    expect(parsed?.getTime()).toBe(original.getTime());
  });

  it.each([
    ["N/A"], // legacy placeholder that used to be saved on edit
    [""],
    ["2025-03-14"],
    ["3/14/2025"],
    ["02/30/2026"], // would silently roll over to March without the guard
    ["13/01/2026"],
    ["02/29/2025"], // not a leap year
  ])("rejects invalid date %p", (input) => {
    expect(parseMMDDYYYY(input)).toBeNull();
  });

  describe("getTimeBasedGreeting", () => {
    afterEach(() => jest.useRealTimers());
    it.each([
      [0, "Good Morning"],
      [11, "Good Morning"],
      [12, "Good Afternoon"],
      [17, "Good Afternoon"],
      [18, "Good Evening"],
      [23, "Good Evening"],
    ])("hour %p → %p", (hour, greeting) => {
      jest.useFakeTimers().setSystemTime(new Date(2026, 0, 1, hour, 30));
      expect(getTimeBasedGreeting()).toBe(greeting);
    });
  });
});

describe("qr utils", () => {
  it("generates codes in ASYA-#### format within 1000–9999", () => {
    for (let i = 0; i < 500; i++) {
      const code = generateAssetCode();
      expect(isValidAssetCodeFormat(code)).toBe(true);
      const n = Number(code.slice(5));
      expect(n).toBeGreaterThanOrEqual(1000);
      expect(n).toBeLessThanOrEqual(9999);
    }
  });

  it.each([
    ["ASYA-1234", true],
    ["ASYA-0001", true],
    ["asya-1234", false],
    ["ASYA-123", false],
    ["ASYA-12345", false],
    [" ASYA-1234", false],
    ["AC-MNL-1001", false], // codes from the removed mock print screen
    ["https://example.com", false],
  ])("isValidAssetCodeFormat(%p) → %p", (code, expected) => {
    expect(isValidAssetCodeFormat(code)).toBe(expected);
  });
});

describe("validators", () => {
  it.each([
    ["user@example.com", true],
    ["  user@example.com  ", true],
    ["user@example", false],
    ["user example@x.com", false],
    ["", false],
  ])("isValidEmail(%p) → %p", (email, expected) => {
    expect(isValidEmail(email)).toBe(expected);
  });

  it("isRequired rejects blank and whitespace-only values", () => {
    expect(isRequired("")).toBe(false);
    expect(isRequired("   ")).toBe(false);
    expect(isRequired(" a ")).toBe(true);
  });
});

describe("getFirebaseLoginError", () => {
  it.each([
    "auth/user-not-found",
    "auth/wrong-password",
    "auth/invalid-credential",
  ])("%p → generic credentials message (no account enumeration)", (code) => {
    expect(getFirebaseLoginError(code)).toEqual({
      generalError: "Incorrect email or password. Please try again.",
    });
  });

  it("maps invalid-email to the email field", () => {
    expect(getFirebaseLoginError("auth/invalid-email").emailError).toBeTruthy();
  });

  it("maps rate limiting and unknown errors to general messages", () => {
    expect(getFirebaseLoginError("auth/too-many-requests").generalError).toMatch(
      /too many/i,
    );
    expect(getFirebaseLoginError("auth/something-new").generalError).toMatch(
      /internet connection/i,
    );
  });
});
