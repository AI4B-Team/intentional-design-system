import { useQuery } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ComingSoon } from "@/components/shared/ComingSoon";
import { GHLPushButton } from "@/components/settings/ghl/GHLPushButton";
import { useGHLConnection } from "@/hooks/useGHLIntegration";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganizationId } from "@/hooks/useOrganizationId";
export function GHLSyncCard({
  propertyId,
  ghlContactId,
  ghlLastSync,
  recordType = "property",
}: {
  propertyId: string;
  ghlContactId?: string | null;
  ghlLastSync?: string | null;
  recordType?: "property" | "deal_source";
}) {
  const org = useCurrentOrganizationId();
  const connection = useGHLConnection();
  const lead = useQuery({
    queryKey: ["ghl-lead-status", org, recordType, propertyId],
    enabled: !!org,
    queryFn: async () => {
      if (!org) return null;
      const { data, error } = await supabase
        .from(recordType === "property" ? "properties" : "deal_sources")
        .select("ghl_contact_id,ghl_push_status,ghl_push_error,ghl_last_sync")
        .eq("id", propertyId)
        .eq("organization_id", org)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const contact = lead.data?.ghl_contact_id || ghlContactId;
  const last = lead.data?.ghl_last_sync || ghlLastSync;
  return (
    <Card variant="default" padding="md">
      <CardHeader>
        <CardTitle>GoHighLevel</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Badge
          size="sm"
          variant={
            lead.data?.ghl_push_status === "failed"
              ? "destructive"
              : lead.data?.ghl_push_status === "pushed"
                ? "success"
                : "secondary"
          }
        >
          GHL ·{" "}
          {lead.data?.ghl_push_status === "pushed"
            ? "Pushed"
            : lead.data?.ghl_push_status === "failed"
              ? "Failed"
              : lead.data?.ghl_push_status === "pending"
                ? "Pending"
                : "Not Pushed"}
        </Badge>
        {lead.isError && (
          <p role="alert" className="text-small text-destructive">
            Push status could not load.
          </p>
        )}
        {lead.data?.ghl_push_error && (
          <p className="text-small text-destructive break-words">
            {lead.data.ghl_push_error}
          </p>
        )}
        {last && (
          <p className="text-tiny text-muted-foreground">
            Last Push: {new Date(last).toLocaleString()}
          </p>
        )}
        <GHLPushButton ids={[propertyId]} recordType={recordType} />
        {contact && connection.data?.location_id && (
          <Button variant="ghost" size="sm" asChild>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={`https://app.gohighlevel.com/v2/location/${encodeURIComponent(connection.data.location_id)}/contacts/detail/${encodeURIComponent(contact)}`}
            >
              View In GHL
            </a>
          </Button>
        )}
        <ComingSoon>
          <Button variant="outline" size="sm" disabled>
            Workflow Actions
          </Button>
        </ComingSoon>
      </CardContent>
    </Card>
  );
}
