import * as React from "react";
import { Clock, CheckCircle, XCircle, Eye, FileText, AlertCircle, RefreshCw, Phone, Send, Ban } from "lucide-react";
import { differenceInHours, differenceInDays } from "date-fns";
import { SigningWorkflow } from "@/types/signing-workflow";
import type { EsignEnvelope, EsignRecipient } from "./esign-types";

export type SignatureStatus = "draft" | "pending" | "signed" | "declined" | "expired" | "voided";
export type AIActionMode = "manual" | "ai_assist" | "ai_auto";
export type SendStep = "document" | "signers" | "fields" | "review";

export interface SignatureRequest {
  id: string;
  documentName: string;
  recipientName: string;
  recipientEmail: string;
  status: SignatureStatus;
  createdAt: Date;
  sentAt?: Date;
  signedAt?: Date;
  expiresAt?: Date;
  propertyAddress?: string;
  viewedAt?: Date;
  viewCount?: number;
  lastActivity?: string;
  templateId?: string;
  workflow?: SigningWorkflow;
  dealId?: string;
  dealStatus?: string;
  envelope: EsignEnvelope;
  recipients: EsignRecipient[];
}

export const statusConfig: Record<SignatureStatus, { label: string; color: string; icon: React.ElementType }> = {
  draft: { label: "Draft", color: "bg-muted text-muted-foreground", icon: FileText },
  pending: { label: "Out For Signature", color: "bg-warning/10 text-warning border-warning/20", icon: Clock },
  signed: { label: "Completed", color: "bg-success/10 text-success border-success/20", icon: CheckCircle },
  declined: { label: "Action Required", color: "bg-destructive/10 text-destructive border-destructive/20", icon: XCircle },
  expired: { label: "Expired", color: "bg-muted text-muted-foreground", icon: AlertCircle },
  voided: { label: "Voided", color: "bg-muted text-muted-foreground", icon: Ban },
};

export function formatTimeAgo(date: Date): string {
  const hours = differenceInHours(new Date(), date);
  if (hours < 1) return "Just Now";
  if (hours < 24) return `${hours}h Ago`;
  const days = differenceInDays(new Date(), date);
  if (days < 7) return `${days}d Ago`;
  if (days < 30) return `${Math.floor(days / 7)}w Ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo Ago`;
  return `${Math.floor(days / 365)}y Ago`;
}

export function getNextAction(request: SignatureRequest): { label: string; icon: React.ElementType; color: string } | null {
  if (request.status === "signed") return { label: "Download", icon: CheckCircle, color: "text-success" };
  if (request.status === "pending" && request.expiresAt && differenceInHours(request.expiresAt, new Date()) <= 24) return { label: "Resend — Expires Soon", icon: RefreshCw, color: "text-destructive" };
  if (request.status === "pending" && request.viewedAt && !request.signedAt) {
    const hoursSinceView = differenceInHours(new Date(), request.viewedAt);
    if (hoursSinceView > 6) return { label: `Follow Up — Viewed ${hoursSinceView}h Ago`, icon: Phone, color: "text-warning" };
    return { label: "Waiting — Viewed Recently", icon: Eye, color: "text-muted-foreground" };
  }
  if (request.status === "pending" && !request.viewedAt) return { label: "Waiting — Not Yet Opened", icon: Clock, color: "text-muted-foreground" };
  if (request.status === "declined") return { label: "Call Signer — Declined", icon: Phone, color: "text-destructive" };
  if (request.status === "draft") return { label: "Continue Setup", icon: Send, color: "text-brand" };
  return null;
}
