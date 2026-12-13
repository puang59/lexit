import { redirect } from "next/navigation";

// Stats moved to the dashboard.
export default function StatsPage() {
  redirect("/dashboard");
}
