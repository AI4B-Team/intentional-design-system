import type { ElementType } from "react";
import { Banknote, Building2, Camera, ClipboardList, DollarSign, FileCheck, FilePlus2, FileSignature, FileSpreadsheet, FileText, FolderOpen, Hammer, Home, Key, Landmark, MapPin, Megaphone, Receipt, Scale, ScrollText, SearchCheck, Shield, ShieldCheck, Wrench } from "lucide-react";
import type { FolderColor } from "@/lib/documents";

export const folderColors: Record<FolderColor, { tab: string; card: string; accent: string; text: string; dot: string; name: string }> = {
  blue: { tab: "bg-blue-200", card: "bg-blue-50", accent: "bg-blue-100/50", text: "text-blue-600", dot: "bg-blue-400", name: "Blue" },
  purple: { tab: "bg-purple-200", card: "bg-purple-50", accent: "bg-purple-100/50", text: "text-purple-600", dot: "bg-purple-400", name: "Purple" },
  green: { tab: "bg-emerald-200", card: "bg-emerald-50", accent: "bg-emerald-100/50", text: "text-emerald-600", dot: "bg-emerald-400", name: "Green" },
  orange: { tab: "bg-orange-200", card: "bg-orange-50", accent: "bg-orange-100/50", text: "text-orange-600", dot: "bg-orange-400", name: "Orange" },
  rose: { tab: "bg-rose-200", card: "bg-rose-50", accent: "bg-rose-100/50", text: "text-rose-600", dot: "bg-rose-400", name: "Rose" },
};

const BY_NAME: Record<string, ElementType> = {
  templates: ClipboardList, "company documents": Building2, "legal & compliance": Scale, "marketing materials": Megaphone,
  insurance: Shield, "tax documents": Receipt, "contractors & vendors": Wrench, "proof of funds": DollarSign, properties: Home,
  "signed contracts": FileSignature, "property photos": Camera, contracts: FileCheck, disclosures: ScrollText, "title & escrow": Landmark,
  inspections: SearchCheck, "financing & pof": Banknote, "closing documents": Key, "repairs & rehab": Hammer, "comps & analysis": FileSpreadsheet,
  addendums: FilePlus2, "contract templates": FileCheck, "disclosure templates": ScrollText, "addendum templates": FilePlus2,
  "letter templates": FileText, "entity documents": Building2, "licenses & permits": ShieldCheck, "bank statements": Landmark,
};

export function iconForFolder(name: string, isPropertyRoot = false): ElementType {
  if (isPropertyRoot) return MapPin;
  return BY_NAME[name.trim().toLowerCase()] ?? FolderOpen;
}

export interface FolderTile {
  id: string;
  name: string;
  icon: ElementType;
  color: FolderColor;
  isFavorite: boolean;
  fileCount: number | null;
  lastModified: string | null;
  hasChildren: boolean;
  /** Virtual tiles (Properties, Proof Of Funds, Signed Contracts, unopened properties) have no folder row. */
  virtual?: boolean;
  subtitle?: string;
}
