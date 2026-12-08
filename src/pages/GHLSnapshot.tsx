import { DashboardLayout, PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { ComingSoon } from "@/components/shared/ComingSoon";
import {
  useGHLConnection,
  useGHLPipelines,
  useGHLCustomFields,
} from "@/hooks/useGHLIntegration";
export default function GHLSnapshot() {
  const connection = useGHLConnection();
  const enabled = !!(connection.data?.is_active && connection.data.has_token);
  const pipelines = useGHLPipelines(enabled);
  const fields = useGHLCustomFields(enabled);
  return (
    <DashboardLayout
      breadcrumbs={[
        { label: "Settings", href: "/settings" },
        { label: "Integrations", href: "/settings/integrations" },
        { label: "GHL Snapshot" },
      ]}
    >
      <PageHeader title="GHL Snapshot" />
      <div className="space-y-6">
        <Button variant="primary" asChild>
          <Link to="/settings/integrations">
            {enabled ? "GHL Settings" : "Connect GHL"}
          </Link>
        </Button>
        <ComingSoon>
          <Button variant="outline" disabled>
            Import / Export Snapshot
          </Button>
        </ComingSoon>
        {enabled && (
          <>
            <section>
              <h2 className="font-semibold mb-3">Location Pipelines</h2>
              {pipelines.isError ? (
                <p role="alert">Could Not Load GHL Pipelines</p>
              ) : pipelines.isLoading ? (
                <p>Loading…</p>
              ) : !pipelines.data?.pipelines.length ? (
                <p className="text-muted-foreground">No Pipelines</p>
              ) : (
                pipelines.data.pipelines.map((p) => (
                  <div key={p.id} className="border-b border-border py-3">
                    <h3>{p.name}</h3>
                    <p className="text-small text-muted-foreground">
                      {p.stages.map((s) => s.name).join(" → ")}
                    </p>
                  </div>
                ))
              )}
            </section>
            <section>
              <h2 className="font-semibold mb-3">Location Custom Fields</h2>
              {fields.isError ? (
                <p role="alert">Could Not Load GHL Custom Fields</p>
              ) : fields.isLoading ? (
                <p>Loading…</p>
              ) : !fields.data?.customFields.length ? (
                <p className="text-muted-foreground">No Custom Fields</p>
              ) : (
                fields.data.customFields.map((f) => (
                  <p key={f.id} className="border-b border-border py-2">
                    {f.name}
                  </p>
                ))
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
