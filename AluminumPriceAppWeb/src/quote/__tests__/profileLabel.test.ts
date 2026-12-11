import { describe, expect, it } from "vitest";
import { customerProfileLabel } from "../profileLabel";

describe("customerProfileLabel", () => {
  it("puts the product type before a bare system name", () => {
    expect(customerProfileLabel({ profileName: "EKLIEN · AWR75", configuration: { openingType: "casement_window" } })).toBe("חלון ציר · EKLIEN · AWR75");
    expect(customerProfileLabel({ profileName: "EKLIEN · SWR110-3", configuration: { openingType: "sliding_window" } })).toBe("חלון הזזה · EKLIEN · SWR110-3");
    expect(customerProfileLabel({ profileName: "EKLIEN · AWR75", configuration: { openingType: "hinged_door_double" } })).toBe("דלת ציר דו־כנפית · EKLIEN · AWR75");
  });

  it("keeps names that already say what the product is, and lines without a type", () => {
    expect(customerProfileLabel({ profileName: "קליל 4400 חלון הזזה", configuration: { openingType: "sliding_window" } })).toBe("קליל 4400 חלון הזזה");
    expect(customerProfileLabel({ profileName: "EKLIEN · AWR75" })).toBe("EKLIEN · AWR75");
    expect(customerProfileLabel({ profileName: "", configuration: { openingType: "fixed_window" } })).toBe("חלון קבוע");
  });
});
