import "./globals.css";
import "./pilot.css";
import Shell from "@/components/Shell";
export const metadata = {
  title: "PatchPilot · Your first open-source contribution",
  description:
    "Find an approachable GitHub issue and check setup instructions against the source.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
