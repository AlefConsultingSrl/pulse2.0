import { Outlet, Link, createRootRoute, HeadContent, Scripts, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";

import appCss from "../styles.css?url";
import { UserBottomNav } from "@/components/UserBottomNav";
import { PWAInstallBanner } from "@/components/PWAInstallBanner";
import { InstallAppButton } from "@/components/InstallAppButton";
import { AltaFooter } from "@/components/AltaFooter";
import { getUserCode } from "@/lib/user-identity";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-7xl text-primary">404</h1>
        <h2 className="mt-4 font-serif text-xl text-foreground">Pagina non trovata</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          La pagina che cerchi non esiste o è stata spostata.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Torna alla home
        </Link>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Pulse — Feedback interni" },
      { name: "description", content: "Raccolta periodica di feedback interni." },
      { name: "theme-color", content: "#1f4f5e" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Pulse" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { property: "og:title", content: "Pulse — Feedback interni" },
      { name: "twitter:title", content: "Pulse — Feedback interni" },
      { property: "og:description", content: "Raccolta periodica di feedback interni." },
      { name: "twitter:description", content: "Raccolta periodica di feedback interni." },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/849c981f-c458-4ebb-b89e-d30a044cb01c/id-preview-40a96673--4838f80a-0b90-42ce-b935-5db64f2d77fe.lovable.app-1776952438668.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/849c981f-c458-4ebb-b89e-d30a044cb01c/id-preview-40a96673--4838f80a-0b90-42ce-b935-5db64f2d77fe.lovable.app-1776952438668.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=Work+Sans:wght@300;400;500;600&display=swap" },
      { rel: "manifest", href: `${import.meta.env.BASE_URL}manifest.webmanifest` },
      { rel: "apple-touch-icon", href: `${import.meta.env.BASE_URL}icon-192.png` },
      { rel: "icon", href: `${import.meta.env.BASE_URL}icon-192.png` },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");

  useEffect(() => {
    // Inizializza identità anonima (idempotente)
    getUserCode();
    // Registra service worker (solo fuori dall'iframe della preview)
    if (typeof window === "undefined") return;
    const isInIframe = (() => {
      try { return window.self !== window.top; } catch { return true; }
    })();
    const isPreview =
      window.location.hostname.includes("id-preview--") ||
      window.location.hostname.includes("lovableproject.com") ||
      window.location.hostname.includes("lovable.app");
    if (isInIframe || isPreview) {
      navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
      return;
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
    }
  }, []);

  if (isAdmin) {
    return <Outlet />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-background pb-20">
      <div className="flex-1">
        <Outlet />
      </div>
      <AltaFooter />
      <PWAInstallBanner />
      <InstallAppButton />
      <UserBottomNav />
    </div>
  );
}
