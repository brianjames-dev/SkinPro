import "./globals.css";
import DisableAutocomplete from "./disable-autocomplete";
import { Suspense } from "react";
import ApplicationSession from "./application-session";

export const metadata = {
  title: "SkinPro Web (Local)",
  description: "Local web UI for SkinPro"
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Suspense fallback={children}>
          <ApplicationSession>{children}</ApplicationSession>
        </Suspense>
        <DisableAutocomplete />
      </body>
    </html>
  );
}
