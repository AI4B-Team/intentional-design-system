import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Copy, MailWarning } from "lucide-react";
import { toast } from "sonner";
import type { SigningLink } from "./esign-types";

export function SigningLinksDialog({ links, open, onClose }: { links: SigningLink[]; open: boolean; onClose: () => void }) {
  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success("Signing link copied");
  };
  return <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
    <DialogContent className="sm:max-w-[650px]">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><MailWarning className="h-5 w-5 text-warning" /> Share These Signing Links</DialogTitle>
        <DialogDescription>Choose the recipient below and copy their private signing link. If email delivery is unavailable, share the link manually. Each fresh link replaces that recipient’s previous link.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3 px-6 pb-6">
        {links.map((link) => <div key={link.recipient_id} className="rounded-lg border border-border-subtle p-3 space-y-2">
          <p className="text-sm font-medium">{link.email}</p>
          <p className="text-xs text-muted-foreground break-all">{link.signing_url}</p>
          <Button size="sm" variant="outline" className="gap-2" onClick={() => copy(link.signing_url)}><Copy className="h-3.5 w-3.5" /> Copy Link</Button>
        </div>)}
      </div>
    </DialogContent>
  </Dialog>;
}
