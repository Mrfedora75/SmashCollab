import { describe, expect, it } from "vitest";
import { DELETE_CONFIRM_WORD, isDeleteConfirmation } from "@/lib/delete-account";

describe("delete account confirmation", () => {
  it("accepts only the exact word DELETE", () => {
    expect(isDeleteConfirmation(DELETE_CONFIRM_WORD)).toBe(true);
    expect(isDeleteConfirmation(" DELETE ")).toBe(true);
    expect(isDeleteConfirmation("delete")).toBe(false);
    expect(isDeleteConfirmation("DELETE ME")).toBe(false);
    expect(isDeleteConfirmation("")).toBe(false);
  });
});
