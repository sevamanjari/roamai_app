"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Bot,
  ChevronRight,
  Compass,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  AdminApi,
  AdminApiError,
  getAdminApiBaseUrl,
  hasPermission,
  setStoredAdminToken,
  setStoredMfaToken,
} from "@/lib/apiClient";
import type { AdminAccountDTO, AdminPermission } from "@/lib/types";
import { ErrorState, LoadingState } from "./PageStates";
import { StatusBadge } from "./StatusBadge";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: AdminPermission;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard, permission: "admin:dashboard:read" },
  { href: "/users", label: "Users", icon: Users, permission: "admin:users:read" },
  { href: "/trips", label: "Trips & Jobs", icon: Compass, permission: "admin:trips:read" },
  { href: "/destinations", label: "Destinations", icon: MapPin, permission: "admin:destinations:read" },
  { href: "/ai", label: "AI & Prompts", icon: Bot, permission: "admin:ai:read" },
  { href: "/usage", label: "API Costs", icon: CreditCard, permission: "admin:usage:read" },
  { href: "/health", label: "System Health", icon: Activity, permission: "admin:health:read" },
  { href: "/support", label: "Support Desk", icon: LifeBuoy, permission: "admin:support:read" },
  { href: "/notifications", label: "Notifications", icon: Bell, permission: "admin:notifications:read" },
  { href: "/config", label: "App Config", icon: Settings, permission: "admin:config:read" },
  { href: "/roles", label: "Roles & Admins", icon: ShieldCheck, permission: "admin:roles:read" },
  { href: "/sessions", label: "Sessions", icon: KeyRound },
  { href: "/audit", label: "Audit Logs", icon: ScrollText, permission: "admin:audit:read" },
];

export function AdminShell({
  title,
  breadcrumb,
  children,
}: {
  title: string;
  breadcrumb?: { label: string; href?: string }[];
  children: (ctx: { admin: AdminAccountDTO }) => ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const meQuery = useQuery({
    queryKey: ["admin-me"],
    queryFn: () => AdminApi.getMe(),
    retry: false,
  });

  useEffect(() => {
    if (
      !meQuery.isFetching &&
      meQuery.error instanceof AdminApiError &&
      meQuery.error.status === 401
    ) {
      setStoredAdminToken(null);
      setStoredMfaToken(null);
      queryClient.removeQueries({ queryKey: ["admin-me"] });
      router.replace("/login");
    }
  }, [meQuery.error, meQuery.isFetching, queryClient, router]);

  const handleLogout = async () => {
    await AdminApi.logout().catch(() => {});
    setStoredAdminToken(null);
    setStoredMfaToken(null);
    queryClient.clear();
    router.replace("/login");
  };

  if (meQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <LoadingState message="Verifying administrator session..." />
      </div>
    );
  }

  const isUnauthorized =
    meQuery.error instanceof AdminApiError && meQuery.error.status === 401;

  if (meQuery.isError && !isUnauthorized) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-8">
        <ErrorState
          title="Unable to verify administrator session"
          message={`${
            meQuery.error instanceof Error
              ? meQuery.error.message
              : "Request failed."
          } (Backend: ${getAdminApiBaseUrl()})`}
          onRetry={() => meQuery.refetch()}
        />
        <div className="text-center">
          <Link
            href="/login"
            className="text-xs font-medium text-[#0F3D56] hover:underline"
          >
            Go to Administrator Sign-In
          </Link>
        </div>
      </div>
    );
  }

  if (!meQuery.data?.admin) {
    return (
      <div className="mx-auto max-w-2xl space-y-3 p-8 text-center">
        <LoadingState message="Redirecting to administrator sign-in..." />
        <Link
          href="/login"
          className="inline-block text-xs font-medium text-[#0F3D56] hover:underline"
        >
          Click here if not redirected
        </Link>
      </div>
    );
  }

  const admin = meQuery.data.admin;
  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(admin, item.permission)
  );

  const renderNavLinks = (isMobile = false) => (
    <nav className="flex-1 space-y-1 px-2.5 py-4">
      {visibleNav.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => isMobile && setMobileMenuOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "bg-[#0F3D56] text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#17212A]"
            }`}
            title={collapsed && !isMobile ? item.label : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {(!collapsed || isMobile) && <span>{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F8FA]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden border-r border-slate-200 bg-white transition-all duration-150 lg:flex lg:flex-col ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-3.5">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0F3D56] text-xs font-bold text-white">
                R
              </span>
              <div>
                <p className="text-sm font-bold leading-none text-[#0F3D56]">
                  RoamAI
                </p>
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#0D9488]">
                  Admin Console
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#17212A]"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>
        {renderNavLinks(false)}
        <div className="border-t border-slate-200 p-3">
          {!collapsed && (
            <div className="mb-2.5 rounded-lg bg-[#F5F8FA] p-2.5">
              <p className="truncate text-xs font-semibold text-[#17212A]">
                {admin.name}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {admin.email}
              </p>
              <div className="mt-1.5">
                <StatusBadge label={admin.roleSlug} />
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#17212A]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-sm font-bold text-[#0F3D56]">
                RoamAI Admin
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavLinks(true)}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Link href="/" className="hover:text-[#0F3D56]">
                  Console
                </Link>
                {breadcrumb?.map((b) => (
                  <span key={b.label} className="inline-flex items-center gap-1.5">
                    <ChevronRight className="h-3 w-3 text-slate-400" />
                    {b.href ? (
                      <Link href={b.href} className="hover:text-[#0F3D56]">
                        {b.label}
                      </Link>
                    ) : (
                      <span className="font-medium text-slate-700">{b.label}</span>
                    )}
                  </span>
                ))}
              </div>
              <h1 className="text-base font-semibold text-[#17212A]">{title}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <StatusBadge label="MFA Verified" tone="teal" />
            <Link
              href="/sessions"
              className="hidden rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-block"
            >
              Sessions
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-6">
          {children({ admin })}
        </main>
      </div>
    </div>
  );
}
