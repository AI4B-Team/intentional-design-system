import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad, type SignatureCaptureResult } from "./SignaturePad";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

const pngBlob = async (dataUrl: string) => {
  const response = await fetch(dataUrl); return response.blob();
};

export function MySignatureDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth(); const organizationId = useCurrentOrganizationId(); const queryClient = useQueryClient();
  const [signature, setSignature] = React.useState<SignatureCaptureResult | null>(null);
  const [initials, setInitials] = React.useState<SignatureCaptureResult | null>(null);
  const [typedName, setTypedName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const saved = useQuery({ queryKey: ["my-esign-signature", user?.id, organizationId], enabled: open && !!user && !!organizationId, queryFn: async () => { if (!user || !organizationId) return null; const { data, error } = await supabase.from("esign_user_signatures").select("*").eq("user_id", user.id).eq("organization_id", organizationId).maybeSingle(); if (error) throw error; return data; } });
  React.useEffect(() => { if (saved.data?.typed_name) setTypedName(saved.data.typed_name); }, [saved.data]);
  const save = async () => {
    if (!user || !organizationId || !signature) return toast.error("Draw or type your signature");
    try {
      setSaving(true);
      const base = `${organizationId}/user-signatures/${user.id}`;
      const signaturePath = `${base}/signature.png`;
      const { error: signatureError } = await supabase.storage.from("esign-documents").upload(signaturePath, await pngBlob(signature.dataUrl), { contentType: "image/png", upsert: true });
      if (signatureError) throw signatureError;
      let initialsPath = saved.data?.initials_image_path || null;
      if (initials) { initialsPath = `${base}/initials.png`; const { error } = await supabase.storage.from("esign-documents").upload(initialsPath, await pngBlob(initials.dataUrl), { contentType: "image/png", upsert: true }); if (error) throw error; }
      const { error } = await supabase.from("esign_user_signatures").upsert({ user_id: user.id, organization_id: organizationId, signature_image_path: signaturePath, initials_image_path: initialsPath, typed_name: typedName.trim() || signature.dataUrl && user.user_metadata?.full_name || user.email?.split("@")[0], updated_at: new Date().toISOString() });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["my-esign-signature", user.id] }); toast.success("Your signature is saved"); onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Signature could not be saved"); } finally { setSaving(false); }
  };
  return <Dialog open={open} onOpenChange={(value) => !value && onClose()}><DialogContent className="sm:max-w-[650px]"><DialogHeader><DialogTitle>My Signature</DialogTitle><DialogDescription>Save your signature and optional initials for auto-signing. Images are stored privately in your workspace.</DialogDescription></DialogHeader><div className="max-h-[65vh] space-y-6 overflow-y-auto px-6 pb-2">{saved.isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : <><div className="space-y-2"><Label>Typed Name</Label><Input value={typedName} onChange={(event) => setTypedName(event.target.value)} placeholder={String(user?.user_metadata?.full_name || "Your full name")} /></div><div><Label className="mb-2 block">Signature</Label><SignaturePad signerName={typedName} onComplete={setSignature} />{signature && <p className="mt-1 text-xs text-success">Signature ready to save</p>}</div><div className="border-t border-border-subtle pt-4"><Label className="mb-2 block">Initials (Optional)</Label><SignaturePad signerName={typedName.split(/\s+/).map((part) => part[0]).join("")} onComplete={setInitials} />{initials && <p className="mt-1 text-xs text-success">Initials ready to save</p>}</div></>}</div><div className="border-t border-border-subtle p-6"><Button className="w-full" onClick={save} disabled={saving || !signature}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save Signature</Button></div></DialogContent></Dialog>;
}
