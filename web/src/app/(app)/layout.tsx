import { AccountProvider } from "@/components/app/account";
import { Chrome } from "@/components/app/chrome";
import { Providers } from "@/components/Providers";
import "./app.css";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <AccountProvider>
        <Chrome>{children}</Chrome>
      </AccountProvider>
    </Providers>
  );
}
