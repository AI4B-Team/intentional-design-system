import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SignaturePad } from "./SignaturePad";

describe("SignaturePad recipient name updates", () => {
  it("uses the sender's name when it is entered after the pad opens", () => {
    const { rerender } = render(<SignaturePad signerName="" onComplete={vi.fn()} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Type" }));
    rerender(<SignaturePad signerName="Audit Sender" onComplete={vi.fn()} />);
    expect(screen.getByPlaceholderText("John Smith")).toHaveValue("Audit Sender");
    expect(screen.getByRole("button", { name: "Apply Signature" })).toBeEnabled();
  });

  it("preserves an explicitly customized signing name when the sender name changes", () => {
    const { rerender } = render(<SignaturePad signerName="Audit Sender" onComplete={vi.fn()} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Type" }));
    fireEvent.change(screen.getByPlaceholderText("John Smith"), { target: { value: "A. Sender" } });
    rerender(<SignaturePad signerName="Updated Sender" onComplete={vi.fn()} />);
    expect(screen.getByPlaceholderText("John Smith")).toHaveValue("A. Sender");
  });
});