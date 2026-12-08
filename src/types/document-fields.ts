export type FieldType = "signature" | "initials" | "date_signed" | "text" | "checkbox" | "name" | "email";

export interface DocumentField {
  id: string;
  type: FieldType;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
  required: boolean;
  assignedTo: string;
  recipientName?: string;
  value?: string;
}

export const fieldTypeConfig: Record<FieldType, { label: string; icon: string; defaultWidth: number; defaultHeight: number }> = {
  signature: { label: "Signature", icon: "PenTool", defaultWidth: 24, defaultHeight: 6 },
  initials: { label: "Initials", icon: "Type", defaultWidth: 12, defaultHeight: 5 },
  date_signed: { label: "Date Signed", icon: "Calendar", defaultWidth: 18, defaultHeight: 4 },
  text: { label: "Text", icon: "AlignLeft", defaultWidth: 24, defaultHeight: 4 },
  checkbox: { label: "Checkbox", icon: "CheckSquare", defaultWidth: 4, defaultHeight: 4 },
  name: { label: "Full Name", icon: "Type", defaultWidth: 24, defaultHeight: 4 },
  email: { label: "Email", icon: "AlignLeft", defaultWidth: 24, defaultHeight: 4 },
};
