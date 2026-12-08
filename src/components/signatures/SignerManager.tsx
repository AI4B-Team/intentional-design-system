import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { UserPlus, Trash2, ArrowDownUp, Users } from "lucide-react";
import { toast } from "sonner";
import { createRecipient, recipientColor, type DraftRecipient } from "./signing-draft";

interface SignerManagerProps {
  recipients: DraftRecipient[];
  onRecipientsChange: (recipients: DraftRecipient[]) => void;
  signingOrder: "sequential" | "parallel";
  onSigningOrderChange: (order: "sequential" | "parallel") => void;
  selfSignMode: "none" | "auto" | "manual";
  onSelfSignModeChange: (mode: "none" | "auto" | "manual") => void;
  senderName: string;
  senderEmail: string;
}

export function SignerManager({ recipients, onRecipientsChange, signingOrder, onSigningOrderChange, selfSignMode, onSelfSignModeChange, senderName, senderEmail }: SignerManagerProps) {
  const [newName, setNewName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newRole, setNewRole] = React.useState<DraftRecipient["role"]>("signer");
  const nextOrder = Math.max(0, ...recipients.filter((item) => item.role !== "cc").map((item) => item.routing_order)) + 1;

  const addRecipient = () => {
    const email = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast.error("Enter a valid email address");
    if (recipients.some((item) => item.email.toLowerCase() === email)) return toast.error("That recipient is already included");
    onRecipientsChange([...recipients, createRecipient(newName.trim() || email.split("@")[0], email, newRole === "cc" ? 1 : nextOrder, newRole)]);
    setNewName(""); setNewEmail("");
  };
  const update = (id: string, values: Partial<DraftRecipient>) => onRecipientsChange(recipients.map((item) => item.id === id ? { ...item, ...values } : item));
  const includeSender = (mode: "none" | "auto" | "manual") => {
    onSelfSignModeChange(mode);
    const withoutSender = recipients.filter((item) => !item.is_sender);
    if (mode === "none") return onRecipientsChange(withoutSender);
    const existing = recipients.find((item) => item.is_sender);
    const sender = existing ?? { ...createRecipient(senderName || "Sender", senderEmail, 1), is_sender: true };
    onRecipientsChange([...withoutSender, { ...sender, name: senderName || sender.name, email: senderEmail, role: "signer", routing_order: existing?.routing_order || 1 }]);
  };

  return <div className="space-y-5">
    <div className="flex items-center justify-between rounded-lg border border-border-subtle p-3">
      <div className="flex items-center gap-2"><ArrowDownUp className="h-4 w-4 text-muted-foreground" /><div><Label>Signing Order</Label><p className="text-xs text-muted-foreground">Equal step numbers sign in parallel.</p></div></div>
      <Select value={signingOrder} onValueChange={(value) => onSigningOrderChange(value as "sequential" | "parallel")}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sequential">Sequential</SelectItem><SelectItem value="parallel">Fully Parallel</SelectItem></SelectContent></Select>
    </div>

    <div className="rounded-lg border border-border-subtle p-4 space-y-3">
      <div className="flex items-center justify-between"><div><Label>Include Me</Label><p className="text-xs text-muted-foreground">Add yourself as a signer on this envelope.</p></div><Switch checked={selfSignMode !== "none"} onCheckedChange={(checked) => includeSender(checked ? "manual" : "none")} /></div>
      {selfSignMode !== "none" && <RadioGroup value={selfSignMode} onValueChange={(value) => includeSender(value as "auto" | "manual")} className="grid sm:grid-cols-2 gap-3">
        <Label className="flex items-start gap-2 rounded-md border border-border-subtle p-3 cursor-pointer"><RadioGroupItem value="auto" className="mt-0.5" /><span><span className="block text-sm font-medium">Auto-Sign</span><span className="text-xs text-muted-foreground">Apply your saved signature when sending.</span></span></Label>
        <Label className="flex items-start gap-2 rounded-md border border-border-subtle p-3 cursor-pointer"><RadioGroupItem value="manual" className="mt-0.5" /><span><span className="block text-sm font-medium">Sign In Order</span><span className="text-xs text-muted-foreground">Use your routing number and sign when it is your turn.</span></span></Label>
      </RadioGroup>}
    </div>

    <div className="space-y-2">
      {recipients.map((recipient) => <div key={recipient.id} className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[72px_1fr_120px_auto] items-center gap-2 rounded-lg border border-border-subtle bg-surface-secondary p-3">
        <div className="space-y-1"><Label className="text-[10px]">Step</Label><Input type="number" min={1} max={1000} value={recipient.routing_order} disabled={recipient.role === "cc" || signingOrder === "parallel"} onChange={(event) => update(recipient.id, { routing_order: Math.max(1, Number(event.target.value) || 1) })} className="h-8" /></div>
        <div className="min-w-0"><div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full border ${recipientColor(recipients, recipient.id).badge}`} /><p className="text-sm font-medium truncate">{recipient.name}{recipient.is_sender ? " (You)" : ""}</p></div><p className="text-xs text-muted-foreground truncate">{recipient.email}</p></div>
        <Select value={recipient.role} disabled={recipient.is_sender} onValueChange={(role) => update(recipient.id, { role: role as DraftRecipient["role"] })}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="signer">Signer</SelectItem><SelectItem value="cc">CC</SelectItem><SelectItem value="approver">Approver</SelectItem></SelectContent></Select>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => { if (recipient.is_sender) onSelfSignModeChange("none"); onRecipientsChange(recipients.filter((item) => item.id !== recipient.id)); }}><Trash2 className="h-4 w-4" /></Button>
      </div>)}
      {recipients.length === 0 && <div className="py-8 text-center text-sm text-muted-foreground"><Users className="mx-auto mb-2 h-8 w-8 opacity-40" />No recipients added yet</div>}
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_120px_auto] items-end gap-2 border-t border-border-subtle pt-4">
      <div className="space-y-1"><Label className="text-xs">Name</Label><Input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Recipient name" /></div>
      <div className="space-y-1"><Label className="text-xs">Email</Label><Input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} placeholder="name@example.com" onKeyDown={(event) => event.key === "Enter" && addRecipient()} /></div>
      <Select value={newRole} onValueChange={(value) => setNewRole(value as DraftRecipient["role"])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="signer">Signer</SelectItem><SelectItem value="cc">CC</SelectItem><SelectItem value="approver">Approver</SelectItem></SelectContent></Select>
      <Button variant="outline" className="gap-2" onClick={addRecipient}><UserPlus className="h-4 w-4" /> Add</Button>
    </div>
    <p className="text-xs text-muted-foreground">CC recipients receive only the completed copy and never receive a signing link.</p>
  </div>;
}
