import { describe, expect, it } from "vitest";
import { emailLinks, normalizeEmail } from "../email";

describe("email sending", () => {
  it("accepts only addresses that are written properly", () => {
    expect(normalizeEmail(" dana.levi@example.co.il ")).toBe("dana.levi@example.co.il");
    expect(normalizeEmail("mailto:a@example.com")).toBe("a@example.com");
    expect(normalizeEmail("\u200fa@example.com\u200e")).toBe("a@example.com");
    for (const bad of ["", undefined, "dana", "dana@", "dana@example", "dana@example.", "da na@example.com", "a@b@example.com", "a..b@example.com", "a@example..com", "a@example,com", "דנה@example.com"]) {
      expect(normalizeEmail(bad), String(bad)).toBeNull();
    }
  });

  it("opens a new message with address, subject and text", () => {
    const l = emailLinks("a+b@example.com", "הצעת מחיר & עוד", "שלום\nתודה");
    const gmail = new URL(l.gmail);
    expect([gmail.searchParams.get("to"), gmail.searchParams.get("su"), gmail.searchParams.get("body")]).toEqual(["a+b@example.com", "הצעת מחיר & עוד", "שלום\r\nתודה"]);
    expect(l.app.startsWith("mailto:a%2Bb@example.com?subject=")).toBe(true);
    expect(new URL(l.app).searchParams.get("body")).toBe("שלום\r\nתודה");
  });
});
