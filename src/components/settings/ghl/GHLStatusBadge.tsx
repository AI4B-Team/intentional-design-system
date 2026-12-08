import { Badge } from "@/components/ui/badge";
export function GHLStatusBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  return (
    <Badge
      size="sm"
      variant={
        status === "pushed"
          ? "success"
          : status === "failed"
            ? "destructive"
            : "secondary"
      }
    >
      GHL ·{" "}
      {status === "pushed"
        ? "Pushed"
        : status === "failed"
          ? "Failed"
          : "Pending"}
    </Badge>
  );
}
