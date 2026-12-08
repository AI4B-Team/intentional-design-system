// Resolve legacy integration records from their linked property's workspace.
export async function resolveAppointmentOrganization(
  supabase: any,
  organizationId: string | null | undefined,
  propertyId: string | null | undefined,
): Promise<string | null> {
  if (organizationId) return organizationId;
  if (!propertyId) return null;
  const { data, error } = await supabase
    .from("properties")
    .select("organization_id")
    .eq("id", propertyId)
    .single();
  if (error) {
    console.error("Failed to resolve appointment workspace:", error);
    return null;
  }
  return data?.organization_id ?? null;
}