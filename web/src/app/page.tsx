import { ClientApp } from "@/components/ClientApp";

// never cached by a CDN in front: every visit passes the country check, and a deploy shows at once
export const dynamic = "force-dynamic";

export default function Page() {
  return <ClientApp />;
}
