import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useGHLSyncLogs } from "@/hooks/useGHLIntegration";
import { GHLPushButton } from "./GHLPushButton";
import { callGHLSync } from "@/lib/ghl-sync";
export function GHLPushLog() {
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const logs = useGHLSyncLogs(100, status, date);
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function resume() {
    setPending(true);
    setError("");
    try {
      await callGHLSync("drain_queue");
      client.invalidateQueries({ queryKey: ["ghl-sync-logs"] });
      client.invalidateQueries({ queryKey: ["ghl-lead-status"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="space-y-4 border-t border-border pt-5">
      <h3 className="font-semibold">Push Log</h3>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label>Status</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="success">Pushed</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ghl-log-date">Date (UTC)</Label>
          <Input
            id="ghl-log-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setDate("");
            setStatus("all");
          }}
        >
          Clear Filters
        </Button>
        <GHLPushButton retryAll />
        <Button variant="outline" size="sm" disabled={pending} onClick={resume}>
          Resume Pending
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-small">
          {error}
        </p>
      )}
      {logs.isError ? (
        <p role="alert">Push history could not load.</p>
      ) : logs.isLoading ? (
        <p>Loading Push Log…</p>
      ) : !logs.data?.length ? (
        <p className="text-small text-muted-foreground">No Push Attempts</p>
      ) : (
        <div className="divide-y divide-border">
          {logs.data.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center gap-3 py-3"
            >
              <Badge
                variant={
                  log.status === "success"
                    ? "success"
                    : log.status === "failed"
                      ? "destructive"
                      : "secondary"
                }
                size="sm"
              >
                {log.status === "success"
                  ? "Pushed"
                  : log.status === "failed"
                    ? "Failed"
                    : "Skipped"}
              </Badge>
              <div className="min-w-0 flex-1 text-small">
                <p>
                  {log.record_type === "deal_source" ? "Contact" : "Property"} ·{" "}
                  {log.record_id?.slice(0, 8)}
                </p>
                {log.error_message && (
                  <p className="text-destructive break-words">
                    {log.error_message}
                  </p>
                )}
                {log.ghl_id && (
                  <p className="font-mono text-muted-foreground">
                    GHL {log.ghl_id}
                  </p>
                )}
              </div>
              <time className="text-tiny text-muted-foreground">
                {new Date(log.created_at).toLocaleString()}
              </time>
              {log.status === "failed" &&
                log.record_id &&
                ["property", "deal_source"].includes(log.record_type) && (
                  <GHLPushButton
                    retry
                    ids={[log.record_id]}
                    recordType={
                      log.record_type === "deal_source"
                        ? "deal_source"
                        : "property"
                    }
                  />
                )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
