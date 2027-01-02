import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { BoutonAccidentCompte } from "./securite/BoutonAccident";
import { BandeauAccidents } from "./securite/BandeauAccidents";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { PreviewBanner } from "./PreviewBanner";
import { NotificationBell } from "./NotificationBell";
import { SaintHeaderIcon } from "./header/SaintHeaderIcon";
import { BirthdaysHeaderIcon } from "./header/BirthdaysHeaderIcon";
import { CommandPalette } from "./CommandPalette";
import { Button } from "@/components/ui/button";
import { Search } from "lucide-react";
import { FeedbackButton } from "./feedback/FeedbackButton";
import { ProfileIncompleteBanner } from "./onboarding/ProfileIncompleteBanner";
import { RoleSwitcher } from "./atoms/RoleSwitcher";

export function AppLayout({ children }: { children: ReactNode }) {
  // « En cas d'accident » : en haut à droite de « Mon planning » et « Mon chantier », toujours visible.
  const surLeTerrain = useRouterState({ select: (s) => s.location.pathname === "/mon-planning" || s.location.pathname === "/mon-chantier" });
  return (
    <SidebarProvider>
      <CommandPalette />
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex flex-1 flex-col min-w-0">
          <PreviewBanner />
          <ProfileIncompleteBanner />
          <BandeauAccidents />
          <header className={`flex h-14 items-center border-b border-border bg-background/80 backdrop-blur ${surLeTerrain ? "sticky top-0 z-30 gap-2 px-3" : "gap-3 px-4"}`}>
            <SidebarTrigger className="text-foreground" />
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="hidden h-8 gap-2 text-xs text-muted-foreground md:flex"
                onClick={() => {
                  const event = new KeyboardEvent("keydown", { key: "k", ctrlKey: true });
                  window.dispatchEvent(event);
                }}
                aria-label="Rechercher (Cmd+K)"
              >
                <Search className="h-3 w-3" />
                <span>Rechercher</span>
                <kbd className="ml-1 rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
              </Button>
              {surLeTerrain && <BoutonAccidentCompte />}
              <span className={surLeTerrain ? "hidden items-center gap-2 sm:flex" : "contents"}>
                <SaintHeaderIcon />
                <BirthdaysHeaderIcon />
              </span>
              <NotificationBell />
              <RoleSwitcher />
            </div>
          </header>
          <main className="flex-1 bg-background">{children}</main>
        </div>
      </div>
      <FeedbackButton />
    </SidebarProvider>
  );
}
