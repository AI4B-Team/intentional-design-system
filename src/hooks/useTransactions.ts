import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import type { TransactionStageId } from "@/lib/transaction-stages";

/** Property statuses that mean a deal is in a transaction (under contract or beyond). */
export const TRANSACTION_STATUSES = ["under_contract", "marketing", "closing", "closed", "sold"];

export interface Transaction {
  id: string;
  propertyId: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  propertyType: string;
  contractPrice: number | null;
  assignmentFee: number | null;
  arv: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  yearBuilt: number | null;
  stage: TransactionStageId;
  contractDate: Date;
  closingDate: Date | null;
  nextDeadline: { label: string; date: Date } | null;
  buyersMatched: number | null;
  buyersInterested: number | null;
  lastActivity: string;
  seller: { name: string; phone?: string; email?: string; brokerage?: string } | null;
  hasUnreadMessages: boolean;
  photos: string[];
}

const MILESTONE_STAGE: Record<number, TransactionStageId> = { 1: "contract_signed", 2: "due_diligence", 3: "title_escrow", 4: "closing", 5: "sold" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapTransaction(p: any): Transaction {
  const tx = Array.isArray(p.property_transactions) ? p.property_transactions[0] : p.property_transactions;
  const dd = Array.isArray(p.dispo_deals) ? p.dispo_deals[0] : p.dispo_deals;
  const stage: TransactionStageId =
    ["closed", "sold"].includes(p.status) ? "sold"
    : p.status === "marketing" || dd?.status === "active" ? "marketing"
    : p.status === "closing" ? "closing"
    : MILESTONE_STAGE[tx?.current_milestone] || "contract_signed";
  const photos = Array.isArray(dd?.photos) ? dd.photos.map((x: any) => (typeof x === "string" ? x : x?.url)).filter(Boolean) : [];
  return {
    id: tx?.id || p.id,
    propertyId: p.id,
    address: p.address || "",
    city: p.city || "",
    state: p.state || "",
    zip: p.zip || "",
    propertyType: p.property_type || "",
    contractPrice: tx?.accepted_offer != null ? Number(tx.accepted_offer) : dd?.contract_price != null ? Number(dd.contract_price) : null,
    assignmentFee: dd?.assignment_fee != null ? Number(dd.assignment_fee) : null,
    arv: p.arv != null ? Number(p.arv) : null,
    beds: p.beds ?? null,
    baths: p.baths != null ? Number(p.baths) : null,
    sqft: p.sqft ?? null,
    yearBuilt: p.year_built ?? null,
    stage,
    contractDate: new Date(tx?.accepted_offer_date || tx?.created_at || p.updated_at),
    closingDate: null,
    nextDeadline: null,
    buyersMatched: null,
    buyersInterested: dd?.interest_count ?? null,
    lastActivity: tx?.updated_at || p.updated_at,
    seller: p.owner_name ? { name: p.owner_name, phone: p.owner_phone || undefined, email: p.owner_email || undefined } : null,
    hasUnreadMessages: false,
    photos,
  };
}

const SELECT = "id, address, city, state, zip, property_type, arv, beds, baths, sqft, year_built, status, owner_name, owner_phone, owner_email, updated_at, property_transactions(id, status, current_milestone, accepted_offer, accepted_offer_date, created_at, updated_at), dispo_deals(status, contract_price, assignment_fee, interest_count, photos)";

/** Org-scoped transactions: properties under contract or beyond, with their transaction and Dispo records. */
export function useTransactions() {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["transactions", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select(SELECT)
        .eq("organization_id", orgId!)
        .in("status", TRANSACTION_STATUSES)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data || []).map(mapTransaction);
    },
  });
}

export function useTransaction(propertyId: string | undefined) {
  const orgId = useCurrentOrganizationId();
  return useQuery({
    queryKey: ["transaction", orgId, propertyId],
    enabled: !!orgId && !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("properties").select(SELECT).eq("organization_id", orgId!).eq("id", propertyId!).maybeSingle();
      if (error) throw error;
      return data ? mapTransaction(data) : null;
    },
  });
}
