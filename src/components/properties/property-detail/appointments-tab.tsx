import { useParams } from "react-router-dom";
import { LinkedAppointments } from "@/components/appointments/LinkedAppointments";
export function AppointmentsTab() {
  const { id } = useParams();
  return <LinkedAppointments propertyId={id} all />;
}
