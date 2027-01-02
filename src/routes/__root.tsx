import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Check, CheckCircle2, Copy } from "lucide-react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Footer, Header } from "@/components/site";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import {
  DEFAULT_SETTINGS,
  getPathwayDisplayName,
  getSiteSettings,
  isSyntheticPaystackEmail,
  notifySubscriptionUpdated,
  OPEN_RESTORE_ACCESS_EVENT,
  saveSubscribedSession,
  verifyPaystackPayment,
  type BmsSiteSettings,
  type PathwaySubscription,
} from "@/lib/subscriptions";

const LazySubscriptionModal = lazy(() =>
  import("@/components/career-exploration").then((m) => ({
    default: m.SubscriptionModal,
  })),
);

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Beyond Medical School" },
      {
        name: "description",
        content: "Mentorship, exposure, and opportunity for medical students and professionals.",
      },
      { name: "author", content: "Beyond Medical School" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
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

function PaystackCallbackListener() {
  const [receiptSub, setReceiptSub] = useState<PathwaySubscription | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [siteSettings, setSiteSettings] = useState<BmsSiteSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOpenRestore = () => {
      getSiteSettings().then(setSiteSettings);
      setRestoreOpen(true);
    };
    window.addEventListener(OPEN_RESTORE_ACCESS_EVENT, handleOpenRestore);
    return () => window.removeEventListener(OPEN_RESTORE_ACCESS_EVENT, handleOpenRestore);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const reference = url.searchParams.get("reference") || url.searchParams.get("trxref");
    const isCallback = url.searchParams.get("paystack_callback") === "1";

    if (!reference && !isCallback) return;

    // Clean query params immediately so refreshes don't re-run verification
    url.searchParams.delete("reference");
    url.searchParams.delete("trxref");
    url.searchParams.delete("paystack_callback");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);

    if (!reference) return;

    const toastId = toast.loading("Confirming your Paystack payment...");
    verifyPaystackPayment(reference)
      .then((res) => {
        if (res.success && res.subscription) {
          saveSubscribedSession(res.subscription);
          notifySubscriptionUpdated();
          toast.dismiss(toastId);
          setCopiedRef(false);
          setReceiptSub(res.subscription);
        } else {
          toast.error("Payment not confirmed yet", {
            id: toastId,
            description:
              res.error ||
              "If you completed payment, click 'Restore access' and enter your phone number, email, or reference code.",
            duration: 9000,
          });
        }
      })
      .catch(() => {
        toast.error("Could not confirm payment right now", {
          id: toastId,
          description:
            "Please click 'Restore access' and enter your phone number, email, or reference code.",
          duration: 9000,
        });
      });
  }, []);

  const handleCopyRef = async (refCode: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(refCode);
      } else {
        const input = document.createElement("textarea");
        input.value = refCode;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopiedRef(true);
      toast.success("Reference code copied");
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      toast.error("Could not copy reference code");
    }
  };

  const receiptPlanName = receiptSub ? getPathwayDisplayName(receiptSub.pathway_id) : "";
  const receiptAmount = receiptSub
    ? receiptSub.amount_paid ||
      (receiptSub.amount_minor ? `GHS ${receiptSub.amount_minor / 100}` : "Confirmed")
    : "";
  const showReceiptEmail = Boolean(
    receiptSub?.email && !isSyntheticPaystackEmail(receiptSub.email),
  );

  return (
    <>
      <Dialog
        open={Boolean(receiptSub)}
        onOpenChange={(open) => {
          if (!open) setReceiptSub(null);
        }}
      >
        <DialogContent className="max-w-[420px] p-6 rounded-xl border border-border bg-card shadow-lg">
          {receiptSub && (
            <div className="space-y-5">
              <DialogHeader className="space-y-2 text-left">
                <div className="flex size-10 items-center justify-center rounded-full border border-emerald-200/80 bg-emerald-50 text-[#10B981]">
                  <CheckCircle2 className="size-5" />
                </div>
                <div className="space-y-1">
                  <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
                    Access Unlocked
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    Your {receiptPlanName} payment is confirmed and active.
                  </DialogDescription>
                </div>
              </DialogHeader>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Access reference
                  </div>
                  <div className="font-mono text-sm font-bold tracking-wide text-foreground truncate">
                    {receiptSub.reference_code}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyRef(receiptSub.reference_code)}
                  className="shrink-0 cursor-pointer"
                >
                  {copiedRef ? (
                    <>
                      <Check className="mr-1.5 size-3.5 text-[#10B981]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 size-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>

              <div className="divide-y divide-border/70 border-y border-border/70 text-sm">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <span className="text-muted-foreground">Plan</span>
                  <span className="text-right font-medium text-foreground">{receiptPlanName}</span>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <span className="text-muted-foreground">Amount paid</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {receiptAmount}
                  </span>
                </div>
                {receiptSub.phone_whatsapp && (
                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <span className="text-muted-foreground">Phone</span>
                    <span className="font-medium text-foreground tabular-nums">
                      {receiptSub.phone_whatsapp}
                    </span>
                  </div>
                )}
                {showReceiptEmail && (
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <span className="text-muted-foreground">Receipt email</span>
                    <div className="text-right min-w-0">
                      <div className="font-medium text-foreground truncate">
                        {receiptSub.email}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Paystack receipt sent here
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                Save your reference code or use your phone number anytime to restore access on
                another device.
              </p>

              <Button
                type="button"
                onClick={() => setReceiptSub(null)}
                className="h-11 w-full rounded-lg bg-[#10B981] text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
              >
                Continue to Guides
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {restoreOpen && (
        <Suspense fallback={null}>
          <LazySubscriptionModal
            open={restoreOpen}
            onOpenChange={setRestoreOpen}
            onSuccess={() => setRestoreOpen(false)}
            siteSettings={siteSettings}
            initialMode="verify"
            restoreAnyPathway={true}
            pathwayId="all-pathways"
            pathwayName="All-Access Pass"
          />
        </Suspense>
      )}
    </>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isAdminRoute = pathname.startsWith("/admin");

  if (isAdminRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <Outlet />
        <Toaster />
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <PaystackCallbackListener />
      <Header />
      <main>
        <Outlet />
      </main>
      <Footer />
      <Toaster />
    </QueryClientProvider>
  );
}
