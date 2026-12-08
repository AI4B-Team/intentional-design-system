import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { ComingSoon } from "@/components/shared/ComingSoon";
import { useOrganization } from "@/contexts/OrganizationContext";
import {
  useGHLConnection,
  useConnectGHL,
  useDisconnectGHL,
  useTestGHLConnection,
  useUpdateGHLSettings,
  useGHLPipelines,
  useGHLCustomFields,
  type GHLSettings,
} from "@/hooks/useGHLIntegration";
import { GHLPushLog } from "./GHLPushLog";
import { GHLPushButton } from "./GHLPushButton";
const sourceFields = [
  "owner_name",
  "owner_phone",
  "owner_email",
  "address",
  "city",
  "state",
  "zip",
  "status",
  "source",
  "arv",
  "motivation_score",
];
const destinations = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "address1",
  "city",
  "state",
  "postalCode",
];
const defaults = {
  owner_phone: "phone",
  owner_email: "email",
  address: "address1",
  city: "city",
  state: "state",
  zip: "postalCode",
};
export function GHLIntegrationSection() {
  const query = useGHLConnection();
  const connection = query.data;
  const { membership } = useOrganization();
  const manage = membership?.role === "owner" || membership?.role === "admin";
  const connected = !!(connection?.is_active && connection.has_token);
  const [replace, setReplace] = useState(false);
  const [token, setToken] = useState("");
  const [location, setLocation] = useState("");
  const [message, setMessage] = useState("");
  const connect = useConnectGHL();
  const disconnect = useDisconnectGHL();
  const test = useTestGHLConnection();
  const update = useUpdateGHLSettings();
  const [settings, setSettings] = useState<GHLSettings>({});
  const [mappings, setMappings] = useState<Record<string, string>>(defaults);
  const pipelines = useGHLPipelines(connected && manage);
  const fields = useGHLCustomFields(connected && manage);
  useEffect(() => {
    setSettings(connection?.settings || {});
    setMappings({ ...defaults, ...connection?.field_mappings });
    setLocation(connection?.location_id || "");
    setToken("");
    setReplace(false);
    setMessage("");
  }, [connection]);
  async function saveConnection(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    try {
      await connect.mutateAsync({ apiKey: token, locationId: location });
      setReplace(false);
    } catch {
      /* mutation shows safe error */
    } finally {
      setToken("");
    }
  }
  const pipeline = pipelines.data?.pipelines.find(
    (p) => p.id === settings.pipeline_id,
  );
  return (
    <Card id="ghl" variant="default" padding="md">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          GoHighLevel{" "}
          <Badge variant={connected ? "success" : "secondary"} size="sm">
            {query.isLoading
              ? "Checking…"
              : connected
                ? "Connected"
                : "Not Connected"}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 min-w-0">
        {query.isError ? (
          <p role="alert" className="text-destructive">
            Connection status unavailable.{" "}
            <Button variant="ghost" onClick={() => query.refetch()}>
              Retry
            </Button>
          </p>
        ) : (
          <>
            <p className="text-small">
              {connected
                ? `Connected to ${connection?.account_name || connection?.location_id} (token ••••${connection?.token_last4 || ""})`
                : "Not connected"}
            </p>
            {manage ? (
              !connected || replace ? (
                <form onSubmit={saveConnection} className="space-y-3 max-w-xl">
                  <div className="space-y-1">
                    <Label htmlFor="ghl-private-token">
                      Private Integration Token
                    </Label>
                    <Input
                      id="ghl-private-token"
                      type="password"
                      autoComplete="off"
                      maxLength={4096}
                      required
                      minLength={10}
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                    />
                    <p className="text-tiny text-muted-foreground">
                      In GHL, open Settings → Private Integrations and create a
                      token with contact, opportunity, location, and
                      custom-field access.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ghl-location">Location ID</Label>
                    <Input
                      id="ghl-location"
                      required
                      maxLength={100}
                      pattern="[A-Za-z0-9_-]+"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                    <p className="text-tiny text-muted-foreground">
                      Find the Location ID in GHL Settings → Business Profile,
                      or in your location’s URL.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      type="submit"
                      disabled={connect.isPending}
                    >
                      {connect.isPending ? "Verifying…" : "Connect GHL"}
                    </Button>
                    {replace && (
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => {
                          setReplace(false);
                          setToken("");
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={test.isPending}
                    onClick={async () => {
                      const result = await test
                        .mutateAsync({})
                        .catch(() => null);
                      if (result) setMessage("Connection Verified");
                    }}
                  >
                    Test Connection
                  </Button>
                  <Button variant="outline" onClick={() => setReplace(true)}>
                    Replace Token
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={disconnect.isPending}
                    onClick={() => disconnect.mutate()}
                  >
                    Disconnect
                  </Button>
                </div>
              )
            ) : (
              <p className="text-small text-muted-foreground">
                Only Workspace Owners And Admins Can Change This Connection.
              </p>
            )}
            {message && (
              <p role="status" className="text-success text-small">
                {message}
              </p>
            )}
            {connected && (
              <>
                {manage && (
                  <section className="space-y-4 border-t border-border pt-5">
                    <h3 className="font-semibold">Field Mapping</h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {sourceFields.map((from) => (
                        <div key={from} className="space-y-1 min-w-0">
                          <Label>
                            {from
                              .split("_")
                              .map((v) => v[0].toUpperCase() + v.slice(1))
                              .join(" ")}
                          </Label>
                          <Select
                            value={mappings[from] || "none"}
                            onValueChange={(value) =>
                              setMappings({ ...mappings, [from]: value })
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">
                                {from === "owner_name"
                                  ? "Default Name Split"
                                  : "Not Mapped"}
                              </SelectItem>
                              {destinations.map((to) => (
                                <SelectItem key={to} value={to}>
                                  {to}
                                </SelectItem>
                              ))}
                              {fields.data?.customFields.map((f) => (
                                <SelectItem key={f.id} value={`custom:${f.id}`}>
                                  {f.name} (Custom)
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                    {fields.isError && (
                      <p className="text-small text-destructive">
                        Custom fields unavailable. Check GHL scopes.
                      </p>
                    )}
                    <div className="flex items-center gap-3">
                      <Switch
                        id="ghl-opportunity"
                        checked={!!settings.create_opportunity}
                        onCheckedChange={(v) =>
                          setSettings({ ...settings, create_opportunity: v })
                        }
                      />
                      <Label htmlFor="ghl-opportunity">
                        Create Opportunity
                      </Label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label>Pipeline</Label>
                        <Select
                          value={settings.pipeline_id || "none"}
                          onValueChange={(v) =>
                            setSettings({
                              ...settings,
                              pipeline_id: v === "none" ? "" : v,
                              pipeline_stage_id: "",
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select Pipeline" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No Pipeline</SelectItem>
                            {pipelines.data?.pipelines.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>Stage</Label>
                        <Select
                          disabled={!pipeline}
                          value={settings.pipeline_stage_id || "none"}
                          onValueChange={(v) =>
                            setSettings({
                              ...settings,
                              pipeline_stage_id: v === "none" ? "" : v,
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No Stage</SelectItem>
                            {pipeline?.stages.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {pipelines.isError && (
                      <p className="text-small text-destructive">
                        Pipelines unavailable. Check GHL scopes.
                      </p>
                    )}
                    <div className="space-y-1 max-w-xl">
                      <Label htmlFor="ghl-calendar">
                        Calendar ID (Optional)
                      </Label>
                      <Input
                        id="ghl-calendar"
                        maxLength={100}
                        value={settings.calendar_id || ""}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            calendar_id: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <ComingSoon label="Automatic Push Requires Secure Scheduler Setup">
                        <Switch
                          id="ghl-auto-push"
                          disabled
                          checked={!!settings.auto_push}
                        />
                      </ComingSoon>
                      <Label htmlFor="ghl-auto-push">Auto-Push New Leads</Label>
                    </div>
                    <Button
                      variant="primary"
                      disabled={
                        update.isPending ||
                        (settings.create_opportunity &&
                          !settings.pipeline_stage_id)
                      }
                      onClick={() =>
                        update.mutate({ settings, field_mappings: mappings })
                      }
                    >
                      Save GHL Settings
                    </Button>
                    <ComingSoon>
                      <Button variant="outline" disabled>
                        Two-Way Sync
                      </Button>
                    </ComingSoon>
                  </section>
                )}
                <GHLPushButton allUnpushed />
                <GHLPushLog />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
