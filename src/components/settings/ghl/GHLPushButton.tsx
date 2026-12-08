import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useGHLConnection } from "@/hooks/useGHLIntegration";
import { pushGHLLeads, type GHLBatchStatus } from "@/lib/ghl-sync";
import { Loader2, Upload } from "lucide-react";
export function GHLPushButton({
  ids,
  recordType = "property",
  retryAll = false,
  retry = false,
}: {
  ids?: string[];
  recordType?: "property" | "deal_source";
  retryAll?: boolean;
  retry?: boolean;
}) {
  const connection = useGHLConnection();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<GHLBatchStatus | null>(null);
  const [error, setError] = useState("");
  const connected = connection.data?.is_active && connection.data.has_token;
  async function push() {
    setPending(true);
    setError("");
    setStatus(null);
    try {
      await pushGHLLeads(
        ids,
        recordType,
        setStatus,
        retryAll ? "retry_all_failed" : "bulk_sync",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "GHL push failed");
    } finally {
      setPending(false);
      for (const key of [
        "properties",
        "property",
        "deal-sources",
        "deal-source",
        "ghl-sync-logs",
        "ghl-lead-status",
      ])
        client.invalidateQueries({ queryKey: [key] });
    }
  }
  if (connection.isError)
    return (
      <p role="alert" className="text-small text-destructive">
        GHL connection status unavailable
      </p>
    );
  if (!connected)
    return (
      <Button variant="outline" size="sm" asChild>
        <Link to="/settings/integrations">Connect GHL</Link>
      </Button>
    );
  return (
    <div className="min-w-0 space-y-2">
      <Button
        variant="primary"
        size="sm"
        disabled={pending || ids?.length === 0}
        onClick={push}
      >
        {pending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Upload className="mr-2 h-4 w-4" />
        )}
        {pending
          ? "Pushing…"
          : retryAll
            ? "Retry All Failed"
            : retry
              ? "Retry"
              : "Push to GHL"}
      </Button>
      {status && (
        <div aria-live="polite" className="text-small tabular-nums">
          <p>
            {status.pushed} Pushed · {status.failed} Failed · {status.pending}{" "}
            Pending
          </p>
          {status.pending > 0 && (
            <Progress
              value={
                status.total
                  ? ((status.pushed + status.failed) / status.total) * 100
                  : 0
              }
              className="mt-1 h-1.5"
            />
          )}
          {!pending && status.pending > 0 && (
            <p className="text-warning">
              Pending GHL retry. Use the Push Log to resume.
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-small text-destructive break-words">
          {error}
        </p>
      )}
    </div>
  );
}
