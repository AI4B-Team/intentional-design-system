export type EsignRecipient = {
  id: string;
  envelope_id: string;
  organization_id: string;
  name: string;
  email: string;
  role: "signer" | "cc" | "approver";
  routing_order: number;
  status: "pending" | "sent" | "viewed" | "signed" | "declined";
  is_sender: boolean;
  sent_at: string | null;
  viewed_at: string | null;
  last_viewed_at: string | null;
  view_count: number;
  signed_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  signer_ip: string | null;
  signer_user_agent: string | null;
};

export type EsignEnvelope = {
  id: string;
  organization_id: string;
  created_by: string;
  title: string;
  message: string | null;
  status: "draft" | "sent" | "in_progress" | "completed" | "declined" | "voided" | "expired";
  signing_order: "sequential" | "parallel";
  self_sign_mode: "none" | "auto" | "manual";
  source_pdf_path: string;
  page_count: number;
  completed_pdf_path: string | null;
  certificate_pdf_path: string | null;
  template_id: string | null;
  property_id: string | null;
  expires_at: string | null;
  reminder_frequency_days: number | null;
  last_reminder_at: string | null;
  sent_at: string | null;
  completed_at: string | null;
  void_reason: string | null;
  created_at: string;
};

export type EsignEvent = {
  id: string;
  envelope_id: string;
  recipient_id: string | null;
  event_type: string;
  actor_email: string | null;
  ip: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type EsignTemplateField = {
  role_key: string;
  type: "signature" | "initials" | "date_signed" | "text" | "checkbox" | "name" | "email";
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: boolean;
  label?: string;
};

export type EsignTemplateRole = {
  key: string;
  label: string;
  role: "signer" | "cc" | "approver";
  routing_order: number;
  is_sender: boolean;
};

export type EsignTemplate = {
  id: string;
  organization_id: string;
  created_by: string;
  name: string;
  description: string | null;
  category: string;
  source_pdf_path: string;
  page_count: number;
  fields: EsignTemplateField[];
  roles: EsignTemplateRole[];
  created_at: string;
};

export type SigningLink = { recipient_id: string; email: string; signing_url: string };
