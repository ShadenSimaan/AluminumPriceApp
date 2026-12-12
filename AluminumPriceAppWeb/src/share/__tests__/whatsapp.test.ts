import { describe, expect, it } from "vitest";
import { buildWhatsappMessage, normalizeWhatsappPhone, powershellEncoded, whatsappLinks, whatsappSentMessage } from "../whatsapp";

describe("WhatsApp sharing", () => {
  it("normalises Israeli and international numbers", () => {
    expect(normalizeWhatsappPhone("050-123-4567")).toBe("972501234567");
    expect(normalizeWhatsappPhone("+972 50 123 4567")).toBe("972501234567");
    expect(normalizeWhatsappPhone("00972501234567")).toBe("972501234567");
    expect(normalizeWhatsappPhone("+972 050-1234567")).toBe("972501234567");
    expect(normalizeWhatsappPhone("501234567")).toBe("972501234567");
    expect(normalizeWhatsappPhone("04-8123456")).toBe("97248123456");
    expect(normalizeWhatsappPhone("")).toBeNull();
    expect(normalizeWhatsappPhone("12")).toBeNull();
  });

  it("writes a short message with the document and, when shown, the total", () => {
    const msg = buildWhatsappMessage({ customerName: "לכבוד משה כהן", documentLabel: "הצעת מחיר", documentNumber: 7, grandTotal: 28464.53, showTotal: true });
    expect(msg).toMatch(/^שלום משה כהן,/);
    expect(msg).toMatch(/מצורפת הצעת מחיר מס׳ 0007 מאת אלום סמעאן סאמי\./);
    expect(msg).toMatch(/סה״כ לתשלום: .*28,464\.53/);
    expect(buildWhatsappMessage({ customerName: "דנה", documentLabel: "הצעת מחיר", grandTotal: 100, showTotal: false })).not.toMatch(/סה״כ/);
  });

  it("builds desktop and web chat links with the message", () => {
    const l = whatsappLinks("972501234567", "שלום");
    expect(l.desktop).toBe("whatsapp://send?phone=972501234567&text=%D7%A9%D7%9C%D7%95%D7%9D");
    expect(l.web).toBe("https://wa.me/972501234567?text=%D7%A9%D7%9C%D7%95%D7%9D");
  });

  it("without a number, opens WhatsApp's chat picker instead of a chat", () => {
    expect(whatsappLinks(null, "שלום")).toEqual({ desktop: "whatsapp://send?text=%D7%A9%D7%9C%D7%95%D7%9D", web: "https://wa.me/?text=%D7%A9%D7%9C%D7%95%D7%9D" });
    expect(whatsappSentMessage({ via: "desktop", fileOnClipboard: true, direct: false })).toContain("בחרו למי לשלוח");
    expect(whatsappSentMessage({ via: "desktop", fileOnClipboard: true, direct: true })).toContain("בשיחה");
    expect(whatsappSentMessage({ via: "share", fileOnClipboard: false })).toContain("ה-PDF מצורף");
  });

  it("encodes the clipboard command as UTF-16LE base64 (keeps Hebrew file names intact)", () => {
    const decoded = new TextDecoder("utf-16le").decode(Uint8Array.from(atob(powershellEncoded("א'b")), (c) => c.charCodeAt(0)));
    expect(decoded).toBe("א'b");
  });
});
