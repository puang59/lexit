import { redirect } from "next/navigation";

// The old chat page was never finished; story mode replaces it.
export default function ChatPage() {
  redirect("/story");
}
