import { Card } from "@/components/ui/card";
import { LinkedDocumentsList } from "@/components/documents/LinkedDocumentsList";

export function DocumentsTab({ propertyId }: { propertyId?: string }) {
  if (!propertyId) return null;
  return (
    <Card variant="default" padding="none">
      <LinkedDocumentsList propertyId={propertyId} />
    </Card>
  );
}
