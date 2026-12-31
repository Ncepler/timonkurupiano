import type { Metadata, Viewport } from "next";
import "@fontsource/cormorant-garamond/400.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/400-italic.css";
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/600.css";
import "../vendor/kopp/kopp.css";
import "../vendor/menu/menu.css";
import BuilderCode from "@/components/BuilderCode";
import "./globals.css";

export const metadata: Metadata = {
  title: "Timon Kuru",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#120d0a",
};

/* Before the first paint, so daylight readers never see a dark flash. */
const theme = `try{var t=JSON.parse(localStorage.getItem("tk-settings")||"{}").theme;if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>{children}<BuilderCode /></body>
    </html>
  );
}
