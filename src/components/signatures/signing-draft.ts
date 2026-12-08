import type { EsignRecipient } from "./esign-types";

export type DraftRecipient = Pick<EsignRecipient, "id" | "name" | "email" | "role" | "routing_order" | "is_sender"> & Partial<EsignRecipient>;

export const recipientColorClasses = [
  { badge: "bg-brand/10 text-brand border-brand/30", field: "bg-brand/15 border-brand text-brand" },
  { badge: "bg-info/10 text-info border-info/30", field: "bg-info/15 border-info text-info" },
  { badge: "bg-success/10 text-success border-success/30", field: "bg-success/15 border-success text-success" },
  { badge: "bg-warning/10 text-warning border-warning/30", field: "bg-warning/15 border-warning text-warning" },
  { badge: "bg-accent text-accent-foreground border-accent", field: "bg-accent border-accent-foreground text-accent-foreground" },
  { badge: "bg-destructive/10 text-destructive border-destructive/30", field: "bg-destructive/15 border-destructive text-destructive" },
];

export function recipientColor(recipients: DraftRecipient[], recipientId: string) {
  const index = Math.max(0, recipients.findIndex((recipient) => recipient.id === recipientId));
  return recipientColorClasses[index % recipientColorClasses.length];
}

export function createRecipient(name: string, email: string, routingOrder: number, role: DraftRecipient["role"] = "signer"): DraftRecipient {
  return { id: crypto.randomUUID(), name, email, role, routing_order: routingOrder, is_sender: false };
}
