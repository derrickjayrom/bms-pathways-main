import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  RefreshCw,
  Eye,
  EyeOff,
  ExternalLink,
  Trash2,
  LogOut,
  AlertTriangle,
  Copy,
  Upload,
  Plus,
  Download,
  Sun,
  Moon,
  Pencil,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import {
  getAllSubscriptions,
  getSiteSettings,
  updateSiteSetting,
  updateSubscriptionStatus,
  deleteSubscription,
  resetSubscriptionDevice,
  unbindAllSubscriptionDevices,
  buildAdminWhatsAppReplyLink,
  buildWhatsAppLink,
  checkDatabaseSetup,
  BMS_DATABASE_SETUP_SQL,
  BMS_STORAGE_FIX_SQL,
  uploadGuidePdf,
  uploadUkGuidePdf,
  uploadAustraliaGuidePdf,
  uploadCanadaGuidePdf,
  uploadAnyResourceFile,
  getAllUploadedResources,
  saveUploadedResource,
  updateUploadedResource,
  deleteUploadedResource,
  setPrimaryResource,
  getAllAdminLeads,
  deleteAdminLead,
  triggerFileDownload,
  verifyAdminPasscode,
  verifyPaystackPayment,
  parseAndValidateGhanaPhone,
  grantManualSubscription,
  getStoredAdminPasscode,
  setStoredAdminPasscode,
  type PathwaySubscription,
  type BmsSiteSettings,
  type BmsResourceItem,
  type AdminLeadsBundle,
  type AdminLeadTable,
  DEFAULT_SETTINGS,
} from "@/lib/subscriptions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const ADMIN_SESSION_KEY = "bms_admin_session_auth";
const ADMIN_THEME_KEY = "bms_admin_theme";

function isSyntheticEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase().endsWith("@pay.beyondmedicalschool.com");
}

function extractGhsAmount(raw?: string | null): number | null {
  if (!raw) return null;
  const ghsMatch = raw.match(/GHS\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (ghsMatch && ghsMatch[1]) {
    const num = Number(ghsMatch[1]);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function syncLabelWithGhs(currentLabel: string | undefined, nextGhs: string): string {
  const clean = nextGhs.trim();
  if (!clean) return currentLabel || "";
  if (currentLabel && /GHS\s*[0-9.]*/i.test(currentLabel)) {
    return currentLabel.replace(/GHS\s*[0-9.]*/i, `GHS ${clean}`);
  }
  return `GHS ${clean}`;
}

function formatPathwayLabel(pathwayId?: string | null): string {
  const id = (pathwayId || "").toLowerCase().trim();
  if (id === "all-pathways" || id === "all") return "All-Access";
  if (id === "uk-residency" || id === "uk-plab") return "U.K. PLAB";
  if (id === "uk-postgraduate" || id === "postgraduate") return "UK Postgraduate";
  if (id === "australia-residency" || id === "amc" || id === "australia") return "Australia AMC";
  if (id === "canada-residency" || id === "carms" || id === "canada") return "Canada CaRMS";
  return "U.S. Residency";
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Neutralize spreadsheet formula injection while keeping valid phone numbers (+233...) and plain numbers intact
  const isPhone = /^\+[0-9\s()-]{6,}$/.test(str.trim());
  const isPlainNumber = /^-?[0-9]+(\.[0-9]+)?$/.test(str.trim());
  if (!isPhone && !isPlainNumber && /^[=@|%+\-]|^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const csvContent = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminSubscriptionsDashboard() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [themeReady, setThemeReady] = useState<boolean>(false);
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState("");

  // Hydrate persisted admin theme and scope .dark class strictly to the admin page
  useEffect(() => {
    try {
      const saved = localStorage.getItem(ADMIN_THEME_KEY);
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
      }
    } catch {
      // ignore storage errors
    }
    setThemeReady(true);
    return () => {
      document.documentElement.classList.remove("dark");
    };
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem(ADMIN_THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme, themeReady]);

  const toggleTheme = () => setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const [activeTab, setActiveTab] = useState<"subscriptions" | "resources" | "leads" | "settings">(
    "subscriptions",
  );
  const [subscriptions, setSubscriptions] = useState<PathwaySubscription[]>([]);
  const [leads, setLeads] = useState<AdminLeadsBundle>({
    newsletter: [],
    contacts: [],
    joins: [],
    feedback: [],
  });
  const [leadsSubTab, setLeadsSubTab] = useState<"contacts" | "joins" | "newsletter" | "feedback">(
    "contacts",
  );
  const [leadsSearch, setLeadsSearch] = useState("");
  const [settings, setSettings] = useState<BmsSiteSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: "danger" | "warning" | "default";
    action: () => Promise<void> | void;
    isLoading?: boolean;
  } | null>(null);

  // Multi-resource library state
  const [uploadedResources, setUploadedResources] = useState<BmsResourceItem[]>([]);
  const [resourceFilter, setResourceFilter] = useState<string>("all");
  const [resourceSearch, setResourceSearch] = useState<string>("");
  const [selectedResourceFile, setSelectedResourceFile] = useState<File | null>(null);
  const [uploadingResource, setUploadingResource] = useState<boolean>(false);
  const [uploadModalOpen, setUploadModalOpen] = useState<boolean>(false);
  const [editingResource, setEditingResource] = useState<BmsResourceItem | null>(null);
  const [savingResourceEdit, setSavingResourceEdit] = useState<boolean>(false);
  const [editResourceForm, setEditResourceForm] = useState({
    title: "",
    category: "U.K. PLAB",
    resource_type: "Complete Guide",
    pathway_id: "uk-residency",
    description: "",
    is_gated: true,
  });
  const [newResourceForm, setNewResourceForm] = useState({
    title: "",
    category: "U.K. PLAB",
    resource_type: "Complete Guide",
    description: "",
    is_gated: true,
    is_primary_guide: false,
    pathway_id: "uk-residency",
    direct_url: "",
  });

  // Filters & search
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">(
    "all",
  );
  const [pathwayFilter, setPathwayFilter] = useState<
    | "all"
    | "all-pathways"
    | "us-residency"
    | "uk-residency"
    | "uk-postgraduate"
    | "australia-residency"
    | "canada-residency"
  >("all");

  // Editable settings form state
  const [settingsForm, setSettingsForm] = useState<BmsSiteSettings>(DEFAULT_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadingUkPdf, setUploadingUkPdf] = useState(false);
  const [uploadingAusPdf, setUploadingAusPdf] = useState(false);
  const [uploadingCanPdf, setUploadingCanPdf] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  // Manual grant access modal state
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantPhone, setGrantPhone] = useState("");
  const [grantPathway, setGrantPathway] = useState("all-pathways");
  const [grantName, setGrantName] = useState("");
  const [grantNote, setGrantNote] = useState("");
  const [grantError, setGrantError] = useState<string | null>(null);
  const [grantSubmitting, setGrantSubmitting] = useState(false);

  // Check existing session (requires both auth flag and stored passcode for RPCs)
  useEffect(() => {
    const session = sessionStorage.getItem(ADMIN_SESSION_KEY);
    const storedCode = getStoredAdminPasscode();
    if (session === "authenticated" && storedCode) {
      setIsAuthenticated(true);
    } else if (session === "authenticated" && !storedCode) {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    }
  }, []);

  // Fetch settings & subscriptions when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [fetchedSettings, fetchedSubs, dbCheck, fetchedResources, fetchedLeads] =
        await Promise.all([
          getSiteSettings(),
          getAllSubscriptions(),
          checkDatabaseSetup(),
          getAllUploadedResources(),
          getAllAdminLeads(),
        ]);
      setSettings(fetchedSettings);
      setSettingsForm(fetchedSettings);
      setSubscriptions(fetchedSubs);
      setUploadedResources(fetchedResources);
      setLeads(fetchedLeads);
      if (!dbCheck.tablesExist) {
        setMissingTables(dbCheck.missingTables);
      } else {
        setMissingTables([]);
      }
    } catch (err) {
      console.error("Error loading admin data:", err);
      toast.error("Failed to load admin data. Check Supabase connection.");
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [fetchedSettings, fetchedSubs, dbCheck, fetchedResources, fetchedLeads] =
        await Promise.all([
          getSiteSettings(),
          getAllSubscriptions(),
          checkDatabaseSetup(),
          getAllUploadedResources(),
          getAllAdminLeads(),
        ]);
      setSettings(fetchedSettings);
      setSettingsForm(fetchedSettings);
      setSubscriptions(fetchedSubs);
      setUploadedResources(fetchedResources);
      setLeads(fetchedLeads);
      if (!dbCheck.tablesExist) {
        setMissingTables(dbCheck.missingTables);
        toast.warning("Supabase tables not detected in database yet");
      } else {
        setMissingTables([]);
        toast.success("Data refreshed successfully");
      }
    } catch (err) {
      console.error(err);
      toast.error("Error refreshing data");
    } finally {
      setRefreshing(false);
    }
  };

  // Auth handler (verifies passcode server-side via RPC — never reads secret to browser)
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");

    const check = await verifyAdminPasscode(passcode);
    if (check.valid) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, "authenticated");
      setStoredAdminPasscode(passcode.trim());
      setIsAuthenticated(true);
      toast.success("Admin authenticated successfully!");
    } else {
      setAuthError(check.error || "Invalid passcode. Please enter the correct admin key.");
      toast.error("Access denied: Incorrect passcode");
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setStoredAdminPasscode("");
    setIsAuthenticated(false);
    setPasscode("");
    toast.info("Logged out from admin portal");
  };

  // Action: Verify pending Paystack payment directly against Paystack API
  const handleVerifyPaystackRow = async (sub: PathwaySubscription) => {
    const ref = (sub.paystack_reference || sub.reference_code || "").trim();
    if (!ref) {
      toast.error("No Paystack reference found for this record.");
      return;
    }
    setActionLoadingId(sub.id);
    try {
      const res = await verifyPaystackPayment(ref);
      if (res.success && res.subscription) {
        setSubscriptions((prev) =>
          prev.map((item) => (item.id === sub.id ? { ...item, ...res.subscription } : item)),
        );
        toast.success(`Payment confirmed on Paystack! ${sub.full_name} is now approved.`);
      } else if (res.status === "pending") {
        toast.info("Still pending on Paystack", {
          description: res.error || "The customer has not completed payment yet.",
        });
      } else {
        toast.error("Paystack check failed", {
          description: res.error || `Status: ${res.status}`,
        });
      }
    } catch {
      toast.error("Could not contact Paystack verification endpoint.");
    } finally {
      setActionLoadingId(null);
    }
  };

  // Action: Manually grant access (comped / scholarship / offline payment)
  const handleGrantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseAndValidateGhanaPhone(grantPhone);
    if (!parsed.valid) {
      setGrantError(parsed.error || "Please enter a valid mobile number.");
      return;
    }
    setGrantError(null);
    setGrantSubmitting(true);
    try {
      const res = await grantManualSubscription({
        phone: parsed.e164,
        pathwayId: grantPathway,
        fullName: grantName,
        notes: grantNote,
      });
      if (res.success && res.subscription) {
        setSubscriptions((prev) => [res.subscription!, ...prev]);
        toast.success("Access granted!", {
          description: `${parsed.displayFormat} unlocked (${res.subscription.reference_code}).`,
        });
        setGrantOpen(false);
        setGrantPhone("");
        setGrantPathway("all-pathways");
        setGrantName("");
        setGrantNote("");
      } else {
        setGrantError(res.error || "Could not grant access.");
        toast.error(res.error || "Could not grant access.");
      }
    } finally {
      setGrantSubmitting(false);
    }
  };

  // Action: Approve
  const handleApprove = async (sub: PathwaySubscription) => {
    setActionLoadingId(sub.id);
    try {
      const ok = await updateSubscriptionStatus(sub.id, "approved", null, getStoredAdminPasscode());
      if (ok) {
        toast.success(`Approved access for ${sub.full_name}!`);
        // Update local state
        setSubscriptions((prev) =>
          prev.map((item) =>
            item.id === sub.id
              ? { ...item, status: "approved", approved_at: new Date().toISOString() }
              : item,
          ),
        );

        // Offer immediate WhatsApp message
        const notifyUrl = buildAdminWhatsAppReplyLink(
          sub.phone_whatsapp,
          sub.full_name,
          sub.reference_code,
          sub.pathway_id,
        );
        toast("WhatsApp Confirmation Ready", {
          description: `Click to message ${sub.full_name} on WhatsApp that their access is approved.`,
          action: {
            label: "Send WhatsApp",
            onClick: () => window.open(notifyUrl, "_blank"),
          },
          duration: 8000,
        });
      } else {
        toast.error("Failed to approve subscription");
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  // Action: Revoke
  const handleRevoke = async (sub: PathwaySubscription) => {
    setConfirmDialog({
      isOpen: true,
      title: "Revoke Access Confirmation",
      description: `Revoke access for ${sub.full_name} (${sub.reference_code})?\n\nTheir access will immediately lock and their status will revert to pending.`,
      confirmLabel: "Revoke Access",
      variant: "warning",
      action: async () => {
        setActionLoadingId(sub.id);
        try {
          const ok = await updateSubscriptionStatus(sub.id, "pending", null, getStoredAdminPasscode());
          if (ok) {
            toast.info(
              `Revoked access for ${sub.full_name}. Status reverted to pending and access locked.`,
            );
            setSubscriptions((prev) =>
              prev.map((item) =>
                item.id === sub.id ? { ...item, status: "pending", approved_at: null } : item,
              ),
            );
          } else {
            toast.error("Failed to revoke access");
          }
        } finally {
          setActionLoadingId(null);
        }
      },
    });
  };

  // Action: Reject
  const handleReject = async (sub: PathwaySubscription) => {
    setConfirmDialog({
      isOpen: true,
      title: "Reject Request Confirmation",
      description: `Are you sure you want to mark ${sub.full_name}'s request (${sub.reference_code}) as rejected?\n\nTheir access will immediately lock.`,
      confirmLabel: "Reject Request",
      variant: "danger",
      action: async () => {
        setActionLoadingId(sub.id);
        try {
          const ok = await updateSubscriptionStatus(sub.id, "rejected", null, getStoredAdminPasscode());
          if (ok) {
            toast.info(`Marked ${sub.full_name} as rejected. Access has been locked.`);
            setSubscriptions((prev) =>
              prev.map((item) =>
                item.id === sub.id ? { ...item, status: "rejected", approved_at: null } : item,
              ),
            );
          } else {
            toast.error("Failed to update status");
          }
        } finally {
          setActionLoadingId(null);
        }
      },
    });
  };

  // Action: Delete
  const handleDelete = async (sub: PathwaySubscription) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Subscription Record",
      description: `Permanently delete request for ${sub.full_name} (${sub.reference_code})?\n\nThis will permanently delete their record from the database and immediately lock access. This action cannot be undone.`,
      confirmLabel: "Permanently Delete",
      variant: "danger",
      action: async () => {
        setActionLoadingId(sub.id);
        try {
          const ok = await deleteSubscription(sub.id, getStoredAdminPasscode());
          if (ok) {
            toast.success("Subscription record permanently deleted");
            setSubscriptions((prev) => prev.filter((item) => item.id !== sub.id));
          } else {
            toast.error("Failed to delete record");
          }
        } finally {
          setActionLoadingId(null);
        }
      },
    });
  };

  // Action: Reset Device Binding
  const handleResetDevice = async (sub: PathwaySubscription) => {
    setConfirmDialog({
      isOpen: true,
      title: "Reset Device Binding",
      description: `Reset registered device for ${sub.full_name} (${sub.reference_code})?\n\nThis will unbind "${sub.last_device_name || "current device"}" so the legitimate owner can activate on their new phone or computer.`,
      confirmLabel: "Reset Device",
      variant: "default",
      action: async () => {
        setActionLoadingId(sub.id);
        try {
          const res = await resetSubscriptionDevice(sub.id, getStoredAdminPasscode());
          if (res.success) {
            toast.success(`Device binding reset for ${sub.full_name}!`, {
              description: "The user can now log in and bind a new device.",
            });
            setSubscriptions((prev) =>
              prev.map((item) =>
                item.id === sub.id
                  ? {
                      ...item,
                      bound_device_id: null,
                      last_device_name: null,
                      device_reset_count: (item.device_reset_count || 0) + 1,
                    }
                  : item,
              ),
            );
          } else {
            toast.error(`Failed to reset device: ${res.error || "Unknown error"}`);
          }
        } finally {
          setActionLoadingId(null);
        }
      },
    });
  };

  // Action: Toggle Device Binding Enforcement
  const handleToggleDeviceBinding = async () => {
    const isCurrentlyEnforced = settings.enable_device_binding === "true";
    const nextVal = isCurrentlyEnforced ? "false" : "true";

    setConfirmDialog({
      isOpen: true,
      title: isCurrentlyEnforced
        ? "Disable Device Binding (Allow All Devices)?"
        : "Enable Strict Single-Device Binding?",
      description: isCurrentlyEnforced
        ? "When disabled, verified users can log in across multiple devices (phone, laptop, tablet) and will NOT be locked out if their browser clears sessions or cookies."
        : "When enabled, each subscription will be strictly locked to the first device/browser that accesses it. Other devices will be blocked.",
      confirmLabel: isCurrentlyEnforced ? "Disable Binding" : "Enable Binding",
      variant: isCurrentlyEnforced ? "default" : "warning",
      action: async () => {
        const res = await updateSiteSetting("enable_device_binding", nextVal);
        if (res.success) {
          setSettings((prev) => ({ ...prev, enable_device_binding: nextVal }));
          setSettingsForm((prev) => ({ ...prev, enable_device_binding: nextVal }));
          toast.success(
            nextVal === "true"
              ? "Strict single-device binding enabled."
              : "Device binding disabled: subscribers can now access on any device without lockout.",
          );
        } else {
          toast.error(`Failed to update setting: ${res.error || "Unknown error"}`);
        }
      },
    });
  };

  // Action: Unbind All Registered Devices
  const handleUnbindAllDevices = () => {
    setConfirmDialog({
      isOpen: true,
      title: "Unbind All User Devices?",
      description:
        "This will clear the registered device for ALL subscribers. Every user will be able to access cleanly without getting locked out. Continue?",
      confirmLabel: "Unbind All Devices",
      variant: "warning",
      action: async () => {
        const res = await unbindAllSubscriptionDevices();
        if (res.success) {
          toast.success(`Successfully unbound ${res.count || "all"} user devices!`, {
            description: "All users can now access without device mismatch errors.",
          });
          setSubscriptions((prev) =>
            prev.map((item) => ({
              ...item,
              bound_device_id: null,
              last_device_name: null,
            })),
          );
        } else {
          toast.error(`Failed to unbind devices: ${res.error || "Unknown error"}`);
        }
      },
    });
  };

  // Action: Save ONLY pricing settings immediately from the Pricing card
  const handleSavePricing = async () => {
    const cleanSingleGhs = (settingsForm.single_price_ghs || "").replace(/[^0-9.]/g, "").trim();
    const cleanAllGhs = (settingsForm.all_access_price_ghs || "").replace(/[^0-9.]/g, "").trim();
    const singleNum = Number(cleanSingleGhs);
    const allNum = Number(cleanAllGhs);

    if (!cleanSingleGhs || !Number.isFinite(singleNum) || singleNum <= 0) {
      toast.error("Please enter a valid positive Single Pathway GHS amount.");
      return;
    }
    if (!cleanAllGhs || !Number.isFinite(allNum) || allNum <= 0) {
      toast.error("Please enter a valid positive All-Access Pass GHS amount.");
      return;
    }

    const nextSingleLabel = (settingsForm.subscription_price || "").trim() || `GHS ${cleanSingleGhs}`;
    const nextAllLabel = (settingsForm.all_access_price || "").trim() || `GHS ${cleanAllGhs}`;

    setSavingPricing(true);
    try {
      const [rSingleGhs, rAllGhs, rSingleLabel, rAllLabel] = await Promise.all([
        updateSiteSetting("single_price_ghs", cleanSingleGhs),
        updateSiteSetting("all_access_price_ghs", cleanAllGhs),
        updateSiteSetting("subscription_price", nextSingleLabel),
        updateSiteSetting("all_access_price", nextAllLabel),
      ]);

      const failures = [rSingleGhs, rAllGhs, rSingleLabel, rAllLabel].filter((r) => !r.success);
      if (failures.length === 0) {
        setSettings((prev) => ({
          ...prev,
          single_price_ghs: cleanSingleGhs,
          all_access_price_ghs: cleanAllGhs,
          subscription_price: nextSingleLabel,
          all_access_price: nextAllLabel,
        }));
        setSettingsForm((prev) => ({
          ...prev,
          single_price_ghs: cleanSingleGhs,
          all_access_price_ghs: cleanAllGhs,
          subscription_price: nextSingleLabel,
          all_access_price: nextAllLabel,
        }));
        toast.success(`Pricing updated: Single GHS ${cleanSingleGhs} · All-Access GHS ${cleanAllGhs}`);
      } else {
        toast.error(`Could not save pricing: ${failures[0]?.error || "Unknown error"}`);
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to save pricing");
    } finally {
      setSavingPricing(false);
    }
  };

  // Action: Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      settingsForm.uk_guide_pdf_url?.includes("supabase.com/dashboard") ||
      settingsForm.guide_pdf_url?.includes("supabase.com/dashboard") ||
      settingsForm.australia_guide_pdf_url?.includes("supabase.com/dashboard")
    ) {
      toast.error("Invalid Supabase URL Detected", {
        description:
          "One of your PDF URLs is a Supabase admin dashboard page (supabase.com/dashboard/...). Please click the 'Upload' button above to upload the file directly, or in Supabase Storage click the '...' menu on the file and choose 'Copy URL'.",
        duration: 9000,
      });
      return;
    }

    const cleanSingleGhs = (settingsForm.single_price_ghs || "").replace(/[^0-9.]/g, "").trim();
    const cleanAllGhs = (settingsForm.all_access_price_ghs || "").replace(/[^0-9.]/g, "").trim();
    const singleNum = Number(cleanSingleGhs);
    const allNum = Number(cleanAllGhs);

    if (!cleanSingleGhs || !Number.isFinite(singleNum) || singleNum <= 0) {
      toast.error("Please enter a valid positive Single Pathway GHS amount.");
      return;
    }
    if (!cleanAllGhs || !Number.isFinite(allNum) || allNum <= 0) {
      toast.error("Please enter a valid positive All-Access Pass GHS amount.");
      return;
    }

    setSavingSettings(true);

    try {
      const p1 = updateSiteSetting("whatsapp_number", settingsForm.whatsapp_number);
      const p2 = updateSiteSetting(
        "whatsapp_default_message",
        settingsForm.whatsapp_default_message,
      );
      const pSingleGhs = updateSiteSetting("single_price_ghs", cleanSingleGhs);
      const pAllGhs = updateSiteSetting("all_access_price_ghs", cleanAllGhs);
      const p3 = updateSiteSetting("subscription_price", settingsForm.subscription_price || `GHS ${cleanSingleGhs}`);
      const pAllAccess = updateSiteSetting(
        "all_access_price",
        settingsForm.all_access_price || `GHS ${cleanAllGhs}`,
      );
      const trimmedNewPasscode = settingsForm.admin_passcode.trim();
      const p4: Promise<{ success: boolean; error?: string }> = trimmedNewPasscode
        ? updateSiteSetting("admin_passcode", trimmedNewPasscode)
        : Promise.resolve({ success: true });
      const pDeviceBinding = updateSiteSetting(
        "enable_device_binding",
        settingsForm.enable_device_binding || "false",
      );
      const p5 = updateSiteSetting("guide_pdf_url", settingsForm.guide_pdf_url || "");
      const p6 = updateSiteSetting("guide_pdf_filename", settingsForm.guide_pdf_filename || "");
      const pUkGuide = updateSiteSetting("uk_guide_pdf_url", settingsForm.uk_guide_pdf_url || "");
      const pUkGuideName = updateSiteSetting(
        "uk_guide_pdf_filename",
        settingsForm.uk_guide_pdf_filename || "",
      );
      const pAusGuide = updateSiteSetting(
        "australia_guide_pdf_url",
        settingsForm.australia_guide_pdf_url || "",
      );
      const pAusGuideName = updateSiteSetting(
        "australia_guide_pdf_filename",
        settingsForm.australia_guide_pdf_filename || "",
      );
      const pCanGuide = updateSiteSetting(
        "canada_guide_pdf_url",
        settingsForm.canada_guide_pdf_url || "",
      );
      const pCanGuideName = updateSiteSetting(
        "canada_guide_pdf_filename",
        settingsForm.canada_guide_pdf_filename || "",
      );

      const [r1, r2, rSingleGhs, rAllGhs, r3, rAllAccess, r4, rDev, r5, r6, rUkGuide, rUkGuideName, rAusGuide, rAusGuideName, rCanGuide, rCanGuideName] =
        await Promise.all([
          p1,
          p2,
          pSingleGhs,
          pAllGhs,
          p3,
          pAllAccess,
          p4,
          pDeviceBinding,
          p5,
          p6,
          pUkGuide,
          pUkGuideName,
          pAusGuide,
          pAusGuideName,
          pCanGuide,
          pCanGuideName,
        ]);
      const failures = [
        r1,
        r2,
        rSingleGhs,
        rAllGhs,
        r3,
        rAllAccess,
        r4,
        rDev,
        r5,
        r6,
        rUkGuide,
        rUkGuideName,
        rAusGuide,
        rAusGuideName,
        rCanGuide,
        rCanGuideName,
      ].filter((r) => !r.success);

      if (failures.length === 0) {
        if (trimmedNewPasscode) {
          setStoredAdminPasscode(trimmedNewPasscode);
        }
        setSettings({
          ...settingsForm,
          single_price_ghs: cleanSingleGhs,
          all_access_price_ghs: cleanAllGhs,
          admin_passcode: "",
        });
        setSettingsForm((prev) => ({
          ...prev,
          single_price_ghs: cleanSingleGhs,
          all_access_price_ghs: cleanAllGhs,
          admin_passcode: "",
        }));
        setMissingTables([]);
        toast.success(
          "Settings saved successfully! Paystack pricing, WhatsApp support, device binding, and guide settings updated.",
        );
      } else {
        const firstError = failures[0]?.error || "";
        if (
          firstError.includes("Could not find the table") ||
          firstError.includes("schema cache") ||
          firstError.includes("bms_settings")
        ) {
          setMissingTables((prev) => Array.from(new Set([...prev, "bms_settings"])));
          toast.error("Database tables have not been created in Supabase yet!", {
            description:
              "Table 'bms_settings' was not found. Please click 'Copy SQL Script' in the banner and run it in your Supabase SQL Editor.",
            duration: 9000,
          });
        } else {
          toast.error(`Could not save settings: ${firstError}`);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to save settings");
    } finally {
      setSavingSettings(false);
    }
  };

  // Action: Handle U.S. Residency PDF Guide Upload
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Please select a valid PDF file.");
      return;
    }

    setUploadingPdf(true);
    try {
      const res = await uploadGuidePdf(file);
      if (res.success && res.url) {
        setSettings((prev) => ({
          ...prev,
          guide_pdf_url: res.url,
          guide_pdf_filename: res.filename || file.name,
        }));
        setSettingsForm((prev) => ({
          ...prev,
          guide_pdf_url: res.url,
          guide_pdf_filename: res.filename || file.name,
        }));
        setStorageError(null);
        toast.success("Complete U.S. Guide PDF uploaded successfully!", {
          description:
            "Subscribers can now click 'DOWNLOAD COMPLETE GUIDE' on the U.S. pathway to download this file.",
        });
        const updated = await getAllUploadedResources();
        setUploadedResources(updated);
      } else {
        const errorMsg = res.error || "Check Supabase Storage";
        setStorageError(errorMsg);
        if (
          errorMsg.toLowerCase().includes("row-level security") ||
          errorMsg.toLowerCase().includes("policy") ||
          errorMsg.toLowerCase().includes("bucket not found") ||
          errorMsg.toLowerCase().includes("nosuchbucket")
        ) {
          toast.error("Upload failed: Supabase Storage bucket policy needed", {
            description:
              "The 'pathway-guides' storage bucket or its RLS policy is not configured yet. Copy the Storage SQL below and run it in Supabase.",
            duration: 8000,
          });
        } else {
          toast.error(`Upload failed: ${errorMsg}`);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload PDF");
    } finally {
      setUploadingPdf(false);
      e.target.value = "";
    }
  };

  // Action: Handle U.K. PLAB PDF Guide Upload
  const handleUkPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Please select a valid PDF file.");
      return;
    }

    setUploadingUkPdf(true);
    try {
      const res = await uploadUkGuidePdf(file);
      if (res.success && res.url) {
        setSettings((prev) => ({
          ...prev,
          uk_guide_pdf_url: res.url,
          uk_guide_pdf_filename: res.filename || file.name,
        }));
        setSettingsForm((prev) => ({
          ...prev,
          uk_guide_pdf_url: res.url,
          uk_guide_pdf_filename: res.filename || file.name,
        }));
        setStorageError(null);
        toast.success("Complete U.K. PLAB Guide PDF uploaded successfully!", {
          description:
            "Subscribers can now click 'DOWNLOAD COMPLETE GUIDE' on the U.K. PLAB pathway to download this file.",
        });
        const updated = await getAllUploadedResources();
        setUploadedResources(updated);
      } else {
        const errorMsg = res.error || "Check Supabase Storage";
        setStorageError(errorMsg);
        if (
          errorMsg.toLowerCase().includes("row-level security") ||
          errorMsg.toLowerCase().includes("policy") ||
          errorMsg.toLowerCase().includes("bucket not found") ||
          errorMsg.toLowerCase().includes("nosuchbucket")
        ) {
          toast.error("Upload failed: Supabase Storage bucket policy needed", {
            description:
              "The 'pathway-guides' storage bucket or its RLS policy is not configured yet. Copy the Storage SQL below and run it in Supabase.",
            duration: 8000,
          });
        } else {
          toast.error(`Upload failed: ${errorMsg}`);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload PDF");
    } finally {
      setUploadingUkPdf(false);
      e.target.value = "";
    }
  };

  // Action: Handle Australian Medical Pathway PDF Guide Upload
  const handleAusPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Please select a valid PDF file.");
      return;
    }

    setUploadingAusPdf(true);
    try {
      const res = await uploadAustraliaGuidePdf(file);
      if (res.success && res.url) {
        setSettings((prev) => ({
          ...prev,
          australia_guide_pdf_url: res.url,
          australia_guide_pdf_filename: res.filename || file.name,
        }));
        setSettingsForm((prev) => ({
          ...prev,
          australia_guide_pdf_url: res.url,
          australia_guide_pdf_filename: res.filename || file.name,
        }));
        setStorageError(null);
        toast.success("Complete Australian Medical Pathway Guide PDF uploaded successfully!", {
          description:
            "Subscribers can now click 'DOWNLOAD COMPLETE GUIDE' on the Australian Medical pathway to download this file.",
        });
        const updated = await getAllUploadedResources();
        setUploadedResources(updated);
      } else {
        const errorMsg = res.error || "Check Supabase Storage";
        setStorageError(errorMsg);
        if (
          errorMsg.toLowerCase().includes("row-level security") ||
          errorMsg.toLowerCase().includes("policy") ||
          errorMsg.toLowerCase().includes("bucket not found") ||
          errorMsg.toLowerCase().includes("nosuchbucket")
        ) {
          toast.error("Upload failed: Supabase Storage bucket policy needed", {
            description:
              "The 'pathway-guides' storage bucket or its RLS policy is not configured yet. Copy the Storage SQL below and run it in Supabase.",
            duration: 8000,
          });
        } else {
          toast.error(`Upload failed: ${errorMsg}`);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload PDF");
    } finally {
      setUploadingAusPdf(false);
      e.target.value = "";
    }
  };

  // Action: Handle Canadian Medical Pathway (CaRMS) PDF Guide Upload
  const handleCanPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Please select a valid PDF file.");
      return;
    }

    setUploadingCanPdf(true);
    try {
      const res = await uploadCanadaGuidePdf(file);
      if (res.success && res.url) {
        setSettings((prev) => ({
          ...prev,
          canada_guide_pdf_url: res.url,
          canada_guide_pdf_filename: res.filename || file.name,
        }));
        setSettingsForm((prev) => ({
          ...prev,
          canada_guide_pdf_url: res.url,
          canada_guide_pdf_filename: res.filename || file.name,
        }));
        setStorageError(null);
        toast.success("Complete Canada Residency Guide PDF uploaded successfully!", {
          description:
            "Subscribers can now click 'ACCESS COMPLETE CaRMS GUIDE' on the Canadian medical pathway to download this file.",
        });
        const updated = await getAllUploadedResources();
        setUploadedResources(updated);
      } else {
        const errorMsg = res.error || "Check Supabase Storage";
        setStorageError(errorMsg);
        if (
          errorMsg.toLowerCase().includes("row-level security") ||
          errorMsg.toLowerCase().includes("policy") ||
          errorMsg.toLowerCase().includes("bucket not found") ||
          errorMsg.toLowerCase().includes("nosuchbucket")
        ) {
          toast.error("Upload failed: Supabase Storage bucket policy needed", {
            description:
              "The 'pathway-guides' storage bucket or its RLS policy is not configured yet. Copy the Storage SQL below and run it in Supabase.",
            duration: 8000,
          });
        } else {
          toast.error(`Upload failed: ${errorMsg}`);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload PDF");
    } finally {
      setUploadingCanPdf(false);
      e.target.value = "";
    }
  };

  // Action: Add / Upload New Resource
  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newResourceForm.title.trim()) {
      toast.error("Please enter a title for this resource.");
      return;
    }

    if (!selectedResourceFile && !newResourceForm.direct_url.trim()) {
      toast.error("Please choose a file to upload or enter a direct file URL.");
      return;
    }

    if (newResourceForm.direct_url.includes("supabase.com/dashboard")) {
      toast.error("Invalid Supabase URL", {
        description:
          "You entered a private Supabase dashboard console link. To get the public download link, click '...' next to the file inside Supabase Storage and choose 'Copy URL'. Or simply use 'Choose File to Upload' above.",
        duration: 9000,
      });
      return;
    }

    setUploadingResource(true);
    try {
      let fileUrl = newResourceForm.direct_url.trim();
      let filename = selectedResourceFile?.name || "BMS-Resource.pdf";
      let fileSize = "";

      if (selectedResourceFile) {
        const uploadRes = await uploadAnyResourceFile(selectedResourceFile);
        if (!uploadRes.success || !uploadRes.url) {
          const err = uploadRes.error || "Failed to upload file to storage";
          setStorageError(err);
          toast.error(`Upload failed: ${err}`);
          setUploadingResource(false);
          return;
        }
        fileUrl = uploadRes.url;
        filename = uploadRes.filename || selectedResourceFile.name;
        fileSize = uploadRes.sizeFormatted || "";
      }

      const saveRes = await saveUploadedResource({
        title: newResourceForm.title.trim(),
        category: newResourceForm.category,
        resource_type: newResourceForm.resource_type,
        description: newResourceForm.description.trim(),
        file_url: fileUrl,
        filename,
        file_size: fileSize,
        is_gated: newResourceForm.is_gated,
        is_primary_guide: newResourceForm.is_primary_guide,
        pathway_id: newResourceForm.pathway_id,
      });

      if (saveRes.success && saveRes.item) {
        toast.success(`"${newResourceForm.title}" added to resource library!`);
        const updated = await getAllUploadedResources();
        setUploadedResources(updated);
        const updatedSettings = await getSiteSettings();
        setSettings(updatedSettings);
        setSettingsForm(updatedSettings);

        // Reset
        setSelectedResourceFile(null);
        setUploadModalOpen(false);
        setNewResourceForm({
          title: "",
          category: "U.K. PLAB",
          resource_type: "Complete Guide",
          description: "",
          is_gated: true,
          is_primary_guide: false,
          pathway_id: "uk-residency",
          direct_url: "",
        });
        const fileInput = document.getElementById("admin-new-resource-file") as HTMLInputElement;
        if (fileInput) fileInput.value = "";
      } else {
        toast.error(`Could not save resource: ${saveRes.error || "Unknown error"}`);
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to add resource");
    } finally {
      setUploadingResource(false);
    }
  };

  // Action: Open Edit Resource modal
  const openEditResource = (resItem: BmsResourceItem) => {
    setEditingResource(resItem);
    setEditResourceForm({
      title: resItem.title,
      category: resItem.category || "General Resources",
      resource_type: resItem.resource_type || "Complete Guide",
      pathway_id: resItem.pathway_id || "all-pathways",
      description: resItem.description || "",
      is_gated: Boolean(resItem.is_gated),
    });
  };

  // Action: Save Resource Edit in place
  const handleSaveResourceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingResource) return;
    if (!editResourceForm.title.trim()) {
      toast.error("Please enter a resource title.");
      return;
    }

    setSavingResourceEdit(true);
    try {
      const updatedItem: BmsResourceItem = {
        ...editingResource,
        title: editResourceForm.title.trim(),
        category: editResourceForm.category,
        resource_type: editResourceForm.resource_type,
        pathway_id: editResourceForm.pathway_id,
        description: editResourceForm.description.trim(),
        is_gated: editResourceForm.is_gated,
      };
      const res = await updateUploadedResource(updatedItem);
      if (res.success && res.item) {
        setUploadedResources((prev) =>
          prev.map((r) => (r.id === res.item!.id ? res.item! : r)),
        );
        setEditingResource(null);
        toast.success("Resource updated");
      } else {
        toast.error(res.error || "Could not update resource.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to update resource");
    } finally {
      setSavingResourceEdit(false);
    }
  };

  // Action: Export filtered subscribers to CSV (for Paystack reconciliation)
  const handleExportSubscribersCsv = () => {
    if (filteredSubscriptions.length === 0) {
      toast.info("No subscribers to export with the current filters.");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      "Date",
      "Reference Code",
      "Paystack Reference",
      "Status",
      "Plan",
      "Amount (GHS)",
      "Currency",
      "Provider",
      "Channel",
      "Full Name",
      "Phone",
      "Email",
      "Paid At",
      "Approved At",
      "Notes",
    ];
    const rows = filteredSubscriptions.map((sub) => {
      const amountGhs =
        typeof sub.amount_minor === "number" && sub.amount_minor > 0
          ? (sub.amount_minor / 100).toFixed(2)
          : (extractGhsAmount(sub.amount_paid)?.toFixed(2) ?? "");
      return [
        sub.created_at ? new Date(sub.created_at).toISOString() : "",
        sub.reference_code,
        sub.paystack_reference || "",
        sub.status,
        formatPathwayLabel(sub.pathway_id),
        amountGhs,
        sub.currency || "GHS",
        sub.payment_provider || "",
        sub.payment_channel || "",
        sub.full_name,
        sub.phone_whatsapp,
        isSyntheticEmail(sub.email) ? "" : sub.email,
        sub.paid_at ? new Date(sub.paid_at).toISOString() : "",
        sub.approved_at ? new Date(sub.approved_at).toISOString() : "",
        sub.notes || "",
      ];
    });
    downloadCsvFile(`bms-subscribers-${today}.csv`, headers, rows);
    toast.success(`Exported ${filteredSubscriptions.length} subscriber(s) to CSV`);
  };

  // Action: Delete Lead record
  const handleDeleteLead = (table: AdminLeadTable, id: string, label: string) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Record",
      description: `Permanently delete ${label}?\n\nThis action cannot be undone.`,
      confirmLabel: "Delete",
      variant: "danger",
      action: async () => {
        const ok = await deleteAdminLead(table, id, getStoredAdminPasscode());
        if (ok) {
          setLeads((prev) => {
            if (table === "contact_messages") {
              return { ...prev, contacts: prev.contacts.filter((x) => x.id !== id) };
            }
            if (table === "join_submissions") {
              return { ...prev, joins: prev.joins.filter((x) => x.id !== id) };
            }
            if (table === "newsletter_subscribers") {
              return { ...prev, newsletter: prev.newsletter.filter((x) => x.id !== id) };
            }
            return { ...prev, feedback: prev.feedback.filter((x) => x.id !== id) };
          });
          toast.success("Record deleted");
        } else {
          toast.error("Failed to delete record");
        }
      },
    });
  };

  // Action: Delete Resource
  const handleDeleteResource = async (resItem: BmsResourceItem) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Resource File",
      description: `Are you sure you want to delete "${resItem.title}"?\n\nStudents will no longer be able to download this file.`,
      confirmLabel: "Delete Resource",
      variant: "danger",
      action: async () => {
        const ok = await deleteUploadedResource(resItem.id);
        if (ok) {
          toast.success("Resource deleted successfully");
          setUploadedResources((prev) => prev.filter((r) => r.id !== resItem.id));
          const updatedSettings = await getSiteSettings();
          setSettings(updatedSettings);
          setSettingsForm(updatedSettings);
        } else {
          toast.error("Failed to delete resource");
        }
      },
    });
  };

  // Action: Set as Primary Guide
  const handleSetPrimaryResource = async (resItem: BmsResourceItem) => {
    const isUk = resItem.pathway_id === "uk-residency" || resItem.category === "U.K. PLAB";
    const isAus =
      resItem.pathway_id === "australia-residency" ||
      resItem.category === "Australia AMC" ||
      resItem.category === "Australian Medical";
    const ok = await setPrimaryResource(resItem.id);
    if (ok) {
      const guideLabel = isAus
        ? "🇦🇺 Australian Medical"
        : isUk
          ? "🇬🇧 U.K. PLAB"
          : "🇺🇸 U.S. Residency";
      toast.success(`"${resItem.title}" is now the Primary ${guideLabel} Guide!`, {
        description: `Subscribers clicking 'DOWNLOAD COMPLETE GUIDE' on the ${guideLabel} roadmap will download this file.`,
      });
      const updated = await getAllUploadedResources();
      setUploadedResources(updated);
      const updatedSettings = await getSiteSettings();
      setSettings(updatedSettings);
      setSettingsForm(updatedSettings);
    } else {
      toast.error("Failed to set primary guide");
    }
  };

  // Filtered resources
  const filteredResources = useMemo(() => {
    return uploadedResources.filter((r) => {
      const matchesFilter =
        resourceFilter === "all" ||
        (resourceFilter === "gated" && r.is_gated) ||
        (resourceFilter === "free" && !r.is_gated) ||
        (resourceFilter === "uk-residency" &&
          (r.pathway_id === "uk-residency" ||
            r.category?.toLowerCase().includes("uk") ||
            r.category?.toLowerCase().includes("plab"))) ||
        (resourceFilter === "australia-residency" &&
          (r.pathway_id === "australia-residency" ||
            r.category?.toLowerCase().includes("australia") ||
            r.category?.toLowerCase().includes("amc"))) ||
        (resourceFilter === "U.S. Residency" &&
          (r.pathway_id === "us-residency" ||
            r.category?.toLowerCase().includes("u.s.") ||
            r.category?.toLowerCase().includes("residency"))) ||
        r.category.toLowerCase().includes(resourceFilter.toLowerCase()) ||
        (r.pathway_id && r.pathway_id.toLowerCase().includes(resourceFilter.toLowerCase()));

      const q = resourceSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.resource_type.toLowerCase().includes(q) ||
        r.filename.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q));

      return matchesFilter && matchesSearch;
    });
  }, [uploadedResources, resourceFilter, resourceSearch]);

  // Filtered subscriptions
  const filteredSubscriptions = useMemo(() => {
    return subscriptions.filter((sub) => {
      const matchesStatus = statusFilter === "all" || sub.status === statusFilter;
      const matchesPathway =
        pathwayFilter === "all" ||
        (pathwayFilter === "all-pathways" &&
          (sub.pathway_id === "all-pathways" || sub.pathway_id === "all")) ||
        (pathwayFilter === "us-residency" &&
          (sub.pathway_id === "us-residency" || sub.pathway_id === "usmle")) ||
        (pathwayFilter === "uk-residency" &&
          (sub.pathway_id === "uk-residency" || sub.pathway_id === "uk-plab")) ||
        (pathwayFilter === "uk-postgraduate" &&
          (sub.pathway_id === "uk-postgraduate" || sub.pathway_id === "postgraduate")) ||
        (pathwayFilter === "australia-residency" &&
          (sub.pathway_id === "australia-residency" || sub.pathway_id === "amc")) ||
        (pathwayFilter === "canada-residency" &&
          (sub.pathway_id === "canada-residency" ||
            sub.pathway_id === "carms" ||
            sub.pathway_id === "canada"));

      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        sub.full_name.toLowerCase().includes(q) ||
        sub.email.toLowerCase().includes(q) ||
        sub.phone_whatsapp.toLowerCase().includes(q) ||
        sub.reference_code.toLowerCase().includes(q);

      return matchesStatus && matchesPathway && matchesSearch;
    });
  }, [subscriptions, statusFilter, pathwayFilter, searchQuery]);

  // Counts
  const counts = useMemo(() => {
    const approvedList = subscriptions.filter((s) => s.status === "approved");
    const revenueGhs = approvedList.reduce((sum, s) => {
      if (typeof s.amount_minor === "number" && s.amount_minor > 0) {
        return sum + s.amount_minor / 100;
      }
      const parsed = extractGhsAmount(s.amount_paid);
      return sum + (parsed ?? 0);
    }, 0);
    const paystackApproved = approvedList.filter((s) => s.payment_provider === "paystack").length;
    const allAccessApproved = approvedList.filter(
      (s) => s.pathway_id === "all-pathways" || s.pathway_id === "all",
    ).length;

    return {
      all: subscriptions.length,
      pending: subscriptions.filter((s) => s.status === "pending").length,
      approved: approvedList.length,
      rejected: subscriptions.filter((s) => s.status === "rejected").length,
      revenueGhs,
      paystackApproved,
      allAccessApproved,
      singleApproved: approvedList.length - allAccessApproved,
      allAccess: subscriptions.filter(
        (s) => s.pathway_id === "all-pathways" || s.pathway_id === "all",
      ).length,
      us: subscriptions.filter(
        (s) => s.pathway_id === "us-residency" || s.pathway_id === "usmle",
      ).length,
      uk: subscriptions.filter(
        (s) => s.pathway_id === "uk-residency" || s.pathway_id === "uk-plab",
      ).length,
      ukPg: subscriptions.filter(
        (s) => s.pathway_id === "uk-postgraduate" || s.pathway_id === "postgraduate",
      ).length,
      aus: subscriptions.filter(
        (s) => s.pathway_id === "australia-residency" || s.pathway_id === "amc",
      ).length,
      can: subscriptions.filter(
        (s) =>
          s.pathway_id === "canada-residency" ||
          s.pathway_id === "carms" ||
          s.pathway_id === "canada",
      ).length,
    };
  }, [subscriptions]);

  const singleChargeNum = Number((settingsForm.single_price_ghs || "").replace(/[^0-9.]/g, ""));
  const allChargeNum = Number((settingsForm.all_access_price_ghs || "").replace(/[^0-9.]/g, ""));
  const singleLabelNum = extractGhsAmount(settingsForm.subscription_price);
  const allLabelNum = extractGhsAmount(settingsForm.all_access_price);
  const hasPriceMismatch =
    (Number.isFinite(singleChargeNum) &&
      singleChargeNum > 0 &&
      singleLabelNum !== null &&
      singleLabelNum !== singleChargeNum) ||
    (Number.isFinite(allChargeNum) &&
      allChargeNum > 0 &&
      allLabelNum !== null &&
      allLabelNum !== allChargeNum);

  const totalLeadsCount =
    leads.contacts.length + leads.joins.length + leads.newsletter.length + leads.feedback.length;

  const filteredContacts = useMemo(() => {
    const q = leadsSearch.toLowerCase().trim();
    if (!q) return leads.contacts;
    return leads.contacts.filter(
      (c) =>
        (c.full_name || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.inquiry_type || "").toLowerCase().includes(q) ||
        (c.message || "").toLowerCase().includes(q),
    );
  }, [leads.contacts, leadsSearch]);

  const filteredJoins = useMemo(() => {
    const q = leadsSearch.toLowerCase().trim();
    if (!q) return leads.joins;
    return leads.joins.filter(
      (j) =>
        (j.full_name || "").toLowerCase().includes(q) ||
        (j.email || "").toLowerCase().includes(q) ||
        (j.role_type || "").toLowerCase().includes(q) ||
        (j.organization || "").toLowerCase().includes(q) ||
        (j.location || "").toLowerCase().includes(q) ||
        (j.primary_interest || "").toLowerCase().includes(q) ||
        (j.achieve_goals || "").toLowerCase().includes(q),
    );
  }, [leads.joins, leadsSearch]);

  const filteredNewsletter = useMemo(() => {
    const q = leadsSearch.toLowerCase().trim();
    if (!q) return leads.newsletter;
    return leads.newsletter.filter((n) => (n.email || "").toLowerCase().includes(q));
  }, [leads.newsletter, leadsSearch]);

  const filteredFeedback = useMemo(() => {
    const q = leadsSearch.toLowerCase().trim();
    if (!q) return leads.feedback;
    return leads.feedback.filter(
      (f) =>
        (f.name || "").toLowerCase().includes(q) ||
        (f.email || "").toLowerCase().includes(q) ||
        (f.feedback || "").toLowerCase().includes(q),
    );
  }, [leads.feedback, leadsSearch]);

  const handleExportLeadsCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (leadsSubTab === "contacts") {
      if (filteredContacts.length === 0) {
        toast.info("No contact messages to export.");
        return;
      }
      downloadCsvFile(
        `bms-contact-messages-${today}.csv`,
        ["Date", "Full Name", "Email", "Inquiry Type", "Message"],
        filteredContacts.map((c) => [
          new Date(c.created_at).toISOString(),
          c.full_name,
          c.email,
          c.inquiry_type,
          c.message,
        ]),
      );
      toast.success(`Exported ${filteredContacts.length} contact message(s) to CSV`);
    } else if (leadsSubTab === "joins") {
      if (filteredJoins.length === 0) {
        toast.info("No join or mentorship applications to export.");
        return;
      }
      downloadCsvFile(
        `bms-join-mentorship-${today}.csv`,
        [
          "Date",
          "Role",
          "Full Name",
          "Email",
          "Organization",
          "Level / Expertise",
          "Location",
          "Primary Interest",
          "Goals",
          "Agreed to Contact",
        ],
        filteredJoins.map((j) => [
          new Date(j.created_at).toISOString(),
          j.role_type,
          j.full_name,
          j.email,
          j.organization,
          j.level_or_expertise,
          j.location,
          j.primary_interest,
          j.achieve_goals,
          j.agreed_to_contact ? "Yes" : "No",
        ]),
      );
      toast.success(`Exported ${filteredJoins.length} application(s) to CSV`);
    } else if (leadsSubTab === "newsletter") {
      if (filteredNewsletter.length === 0) {
        toast.info("No newsletter emails to export.");
        return;
      }
      downloadCsvFile(
        `bms-newsletter-${today}.csv`,
        ["Subscribed At", "Email"],
        filteredNewsletter.map((n) => [new Date(n.created_at).toISOString(), n.email]),
      );
      toast.success(`Exported ${filteredNewsletter.length} newsletter email(s) to CSV`);
    } else {
      if (filteredFeedback.length === 0) {
        toast.info("No feedback entries to export.");
        return;
      }
      downloadCsvFile(
        `bms-site-feedback-${today}.csv`,
        ["Date", "Rating", "Name", "Email", "Feedback"],
        filteredFeedback.map((f) => [
          new Date(f.created_at).toISOString(),
          f.rating,
          f.name,
          f.email,
          f.feedback,
        ]),
      );
      toast.success(`Exported ${filteredFeedback.length} feedback item(s) to CSV`);
    }
  };

  const handleCopyNewsletterEmails = async () => {
    const emails = filteredNewsletter.map((n) => n.email).filter(Boolean);
    if (emails.length === 0) {
      toast.info("No emails to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      toast.success(`Copied ${emails.length} email(s)`);
    } catch {
      toast.error("Could not copy emails");
    }
  };

  // ---------------------------------------------------------------------------
  // RENDER: LOGIN FORM
  // ---------------------------------------------------------------------------
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-surface text-foreground flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[420px] rounded-xl border border-border bg-card p-7 sm:p-9 shadow-sm">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-muted-foreground">Beyond Medical School</p>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Admin sign in
              </h1>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
          </div>

          <p className="text-base text-muted-foreground mb-6">
            Enter your passcode to manage subscriptions, pricing, and resources.
          </p>

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="admin-passcode" className="text-sm font-medium text-foreground">
                Passcode
              </Label>
              <div className="relative">
                <Input
                  id="admin-passcode"
                  type={showPasscode ? "text" : "password"}
                  placeholder="Enter admin passcode"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="h-11 rounded-lg pr-11 text-base"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode(!showPasscode)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                >
                  {showPasscode ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {authError && (
                <p className="text-sm text-destructive flex items-center gap-1.5 pt-0.5">
                  <AlertTriangle size={14} className="shrink-0" /> {authError}
                </p>
              )}
            </div>

            <Button
              type="submit"
              className="h-11 w-full rounded-lg bg-[#10B981] text-base font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
            >
              Sign in
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-border text-center">
            <a
              href="/"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              ← Back to website
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // RENDER: AUTHENTICATED DASHBOARD
  // ---------------------------------------------------------------------------
  const primaryGuideRows = [
    {
      id: "uk",
      label: "U.K. PLAB Guide",
      route: "/career-exploration/uk-residency",
      currentUrl: settings.uk_guide_pdf_url,
      currentFilename: settings.uk_guide_pdf_filename || "BMS-UK-Postgraduate-Pathway-Guide.pdf",
      formUrl: settingsForm.uk_guide_pdf_url || "",
      onFormUrlChange: (val: string) => setSettingsForm({ ...settingsForm, uk_guide_pdf_url: val }),
      inputId: "admin-uk-pdf-input",
      uploading: uploadingUkPdf,
      onUpload: handleUkPdfUpload,
      pathwayId: "uk-residency",
    },
    {
      id: "us",
      label: "U.S. Residency Guide",
      route: "/career-exploration",
      currentUrl: settings.guide_pdf_url,
      currentFilename:
        settings.guide_pdf_filename || "BMS_USMLE_Residency_Pathway_PRESENTABLE (1).pdf",
      formUrl: settingsForm.guide_pdf_url || "",
      onFormUrlChange: (val: string) => setSettingsForm({ ...settingsForm, guide_pdf_url: val }),
      inputId: "admin-us-pdf-input",
      uploading: uploadingPdf,
      onUpload: handlePdfUpload,
      pathwayId: "us-residency",
    },
    {
      id: "aus",
      label: "Australia AMC Guide",
      route: "/career-exploration/australia-residency",
      currentUrl: settings.australia_guide_pdf_url,
      currentFilename:
        settings.australia_guide_pdf_filename || "BMS-Australia-AMC-Pathway-Guide.pdf",
      formUrl: settingsForm.australia_guide_pdf_url || "",
      onFormUrlChange: (val: string) =>
        setSettingsForm({ ...settingsForm, australia_guide_pdf_url: val }),
      inputId: "admin-aus-pdf-input",
      uploading: uploadingAusPdf,
      onUpload: handleAusPdfUpload,
      pathwayId: "australia-residency",
    },
    {
      id: "can",
      label: "Canada CaRMS Guide",
      route: "/career-exploration/canada-residency",
      currentUrl: settings.canada_guide_pdf_url,
      currentFilename:
        settings.canada_guide_pdf_filename || "BMS-Canada-Residency-Pathway-Guide.pdf",
      formUrl: settingsForm.canada_guide_pdf_url || "",
      onFormUrlChange: (val: string) =>
        setSettingsForm({ ...settingsForm, canada_guide_pdf_url: val }),
      inputId: "admin-can-pdf-input",
      uploading: uploadingCanPdf,
      onUpload: handleCanPdfUpload,
      pathwayId: "canada-residency",
    },
  ];

  const navTabs: Array<{
    id: "subscriptions" | "resources" | "leads" | "settings";
    label: string;
    count?: number;
  }> = [
    { id: "subscriptions", label: "Subscribers", count: counts.all },
    { id: "resources", label: "Resources", count: uploadedResources.length },
    { id: "leads", label: "Leads", count: totalLeadsCount },
    { id: "settings", label: "Pricing & Settings" },
  ];

  return (
    <div className="min-h-screen bg-surface text-foreground pb-20 text-base">
      {/* STICKY HEADER */}
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-8 min-w-0">
            <a
              href="/admin/subscriptions"
              className="text-base font-bold tracking-tight text-foreground whitespace-nowrap"
            >
              BMS Admin
            </a>

            <nav className="hidden md:flex items-center gap-6" aria-label="Admin sections">
              {navTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex h-16 items-center gap-2 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span>{tab.label}</span>
                    {typeof tab.count === "number" && (
                      <span className="text-sm font-normal text-muted-foreground tabular-nums">
                        {tab.count}
                      </span>
                    )}
                    {active && (
                      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#10B981]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
            >
              <span className="hidden sm:inline">View site</span>
              <ExternalLink size={14} />
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>

        {/* MOBILE TABS */}
        <nav
          className="flex md:hidden items-center gap-6 border-t border-border px-4 overflow-x-auto"
          aria-label="Admin sections"
        >
          {navTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex h-11 shrink-0 items-center gap-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span className="text-sm font-normal text-muted-foreground tabular-nums">
                    {tab.count}
                  </span>
                )}
                {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#10B981]" />}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 sm:pt-8 space-y-6">
        {/* DATABASE MISSING NOTICE */}
        {missingTables.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 sm:p-5 dark:border-amber-800/70 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle
                size={18}
                className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
              />
              <div className="text-sm text-amber-900 dark:text-amber-200 space-y-0.5">
                <p className="font-semibold">Database setup required in Supabase</p>
                <p className="text-amber-800 dark:text-amber-200/80">
                  Run the migration SQL script in your Supabase SQL Editor to enable subscriptions
                  and settings.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(BMS_DATABASE_SETUP_SQL);
                  toast.success("SQL script copied. Paste and run it in Supabase SQL Editor.");
                }}
                className="h-9 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-3.5 shadow-none cursor-pointer"
              >
                <Copy size={14} className="mr-1.5" /> Copy SQL
              </Button>
              <a
                href="https://supabase.com/dashboard/project/owurtseimitnofbdepoq/sql/new"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 text-sm font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100 dark:hover:bg-amber-900/60"
              >
                SQL Editor <ExternalLink size={13} />
              </a>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 1: SUBSCRIBERS                                                  */}
        {/* =================================================================== */}
        {activeTab === "subscriptions" && (
          <div className="space-y-6">
            {/* UNIFIED KPI STRIP */}
            <div className="rounded-xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
              <div className="p-5 sm:p-6">
                <p className="text-sm font-medium text-muted-foreground">Active subscribers</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {counts.approved}
                </p>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {counts.allAccessApproved} All-Access · {counts.singleApproved} Single
                </p>
              </div>

              <div className="p-5 sm:p-6 border-l border-border lg:border-l-0">
                <p className="text-sm font-medium text-muted-foreground">Verified revenue</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  GHS {counts.revenueGhs.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {counts.paystackApproved} via Paystack
                </p>
              </div>

              <div className="p-5 sm:p-6">
                <p className="text-sm font-medium text-muted-foreground">Pending checkouts</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {counts.pending}
                </p>
                <p className="mt-1.5 text-sm text-muted-foreground">Awaiting payment</p>
              </div>

              <div className="p-5 sm:p-6 border-l border-border lg:border-l-0">
                <p className="text-sm font-medium text-muted-foreground">Active pricing</p>
                <p className="mt-2 text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  GHS {settings.single_price_ghs || "350"} / GHS{" "}
                  {settings.all_access_price_ghs || "550"}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("settings")}
                  className="mt-1.5 text-sm font-medium text-[#10B981] hover:text-[#059669] cursor-pointer"
                >
                  Adjust prices
                </button>
              </div>
            </div>

            {/* TOOLBAR */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    placeholder="Search phone, name, email, or ref..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-10 rounded-lg bg-card pl-10 text-sm"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | "pending" | "approved" | "rejected")
                  }
                  aria-label="Filter by status"
                  className="h-10 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All statuses ({counts.all})</option>
                  <option value="approved">Approved ({counts.approved})</option>
                  <option value="pending">Pending ({counts.pending})</option>
                  <option value="rejected">Rejected ({counts.rejected})</option>
                </select>

                <select
                  value={pathwayFilter}
                  onChange={(e) =>
                    setPathwayFilter(
                      e.target.value as
                        | "all"
                        | "all-pathways"
                        | "us-residency"
                        | "uk-residency"
                        | "uk-postgraduate"
                        | "australia-residency"
                        | "canada-residency",
                    )
                  }
                  aria-label="Filter by plan"
                  className="h-10 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All plans</option>
                  <option value="all-pathways">All-Access ({counts.allAccess})</option>
                  <option value="us-residency">U.S. Residency ({counts.us})</option>
                  <option value="uk-residency">U.K. PLAB ({counts.uk})</option>
                  <option value="uk-postgraduate">UK Postgraduate ({counts.ukPg})</option>
                  <option value="australia-residency">Australia AMC ({counts.aus})</option>
                  <option value="canada-residency">Canada CaRMS ({counts.can})</option>
                </select>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportSubscribersCsv}
                  className="h-10 rounded-lg border-border bg-card px-3.5 text-sm font-medium text-foreground shadow-none hover:bg-surface cursor-pointer"
                >
                  <Download size={15} className="mr-1.5" />
                  Export CSV
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setGrantError(null);
                    setGrantOpen(true);
                  }}
                  className="h-10 rounded-lg bg-[#10B981] px-4 text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
                >
                  <Plus size={16} className="mr-1.5" />
                  Grant access
                </Button>
              </div>
            </div>

            {/* SUBSCRIBERS TABLE */}
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {loading ? (
                <div className="flex items-center justify-center gap-2.5 py-16 text-base text-muted-foreground">
                  <RefreshCw size={17} className="animate-spin" />
                  Loading subscribers...
                </div>
              ) : filteredSubscriptions.length === 0 ? (
                <div className="py-16 px-4 text-center">
                  <p className="text-base font-medium text-foreground">No subscribers found</p>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    Try clearing your filters, or grant access manually for an offline payment.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-surface/70 text-sm font-medium text-muted-foreground">
                        <th className="py-3.5 pl-5 pr-3 font-medium">Subscriber</th>
                        <th className="px-3 py-3.5 font-medium">Plan</th>
                        <th className="px-3 py-3.5 font-medium">Payment</th>
                        <th className="px-3 py-3.5 font-medium">Status</th>
                        <th className="px-3 py-3.5 font-medium">Date</th>
                        <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-sm">
                      {filteredSubscriptions.map((sub) => {
                        const isApproved = sub.status === "approved";
                        const isPending = sub.status === "pending";
                        const isRejected = sub.status === "rejected";
                        const isLoadingRow = actionLoadingId === sub.id;
                        const synthetic = isSyntheticEmail(sub.email);
                        const primaryLabel =
                          sub.phone_whatsapp && synthetic ? sub.phone_whatsapp : sub.full_name;
                        const approveWhatsAppUrl = buildAdminWhatsAppReplyLink(
                          sub.phone_whatsapp,
                          sub.full_name,
                          sub.reference_code,
                          sub.pathway_id,
                        );

                        return (
                          <tr
                            key={sub.id}
                            className="hover:bg-surface/40 transition-colors align-top"
                          >
                            <td className="py-4 pl-5 pr-3">
                              <div className="text-base font-medium text-foreground whitespace-nowrap">
                                {primaryLabel}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm text-muted-foreground">
                                <span className="font-mono">{sub.reference_code}</span>
                                {!synthetic && sub.email && <span>{sub.email}</span>}
                                {sub.phone_whatsapp && !synthetic && (
                                  <span>{sub.phone_whatsapp}</span>
                                )}
                              </div>
                              {sub.notes && (
                                <p className="mt-1 text-sm text-muted-foreground italic max-w-xs truncate">
                                  {sub.notes}
                                </p>
                              )}
                            </td>

                            <td className="px-3 py-4 whitespace-nowrap">
                              <span className="text-sm font-medium text-foreground">
                                {formatPathwayLabel(sub.pathway_id)}
                              </span>
                            </td>

                            <td className="px-3 py-4 whitespace-nowrap">
                              <div className="text-sm font-semibold text-foreground tabular-nums">
                                {sub.amount_paid || "—"}
                              </div>
                              <div className="mt-0.5 text-sm text-muted-foreground capitalize">
                                {sub.payment_provider === "paystack"
                                  ? `Paystack${
                                      sub.payment_channel
                                        ? ` · ${sub.payment_channel.replace(/_/g, " ")}`
                                        : ""
                                    }`
                                  : "Manual"}
                              </div>
                            </td>

                            <td className="px-3 py-4 whitespace-nowrap">
                              <div className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                                <span
                                  className={`size-2.5 rounded-full ${
                                    isApproved
                                      ? "bg-[#10B981]"
                                      : isPending
                                        ? "bg-amber-500"
                                        : "bg-destructive"
                                  }`}
                                />
                                <span>
                                  {isApproved
                                    ? "Approved"
                                    : isPending
                                      ? "Pending"
                                      : isRejected
                                        ? "Rejected"
                                        : sub.status}
                                </span>
                              </div>
                              {sub.bound_device_id && (
                                <div className="mt-1 text-sm text-muted-foreground truncate max-w-[160px]">
                                  {sub.last_device_name || "Device bound"}
                                </div>
                              )}
                            </td>

                            <td className="px-3 py-4 whitespace-nowrap text-sm text-muted-foreground tabular-nums">
                              {new Date(sub.created_at).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </td>

                            <td className="py-4 pl-3 pr-5">
                              <div className="flex items-center justify-end gap-2 flex-wrap">
                                {isPending && sub.payment_provider === "paystack" && (
                                  <button
                                    type="button"
                                    disabled={isLoadingRow}
                                    onClick={() => handleVerifyPaystackRow(sub)}
                                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface disabled:opacity-50 cursor-pointer"
                                  >
                                    {isLoadingRow ? "Checking..." : "Verify"}
                                  </button>
                                )}

                                {isPending && (
                                  <button
                                    type="button"
                                    disabled={isLoadingRow}
                                    onClick={() => handleApprove(sub)}
                                    className="rounded-lg bg-[#10B981] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}

                                {isPending && (
                                  <button
                                    type="button"
                                    disabled={isLoadingRow}
                                    onClick={() => handleReject(sub)}
                                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-destructive hover:bg-surface disabled:opacity-50 cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                )}

                                {isApproved && (
                                  <button
                                    type="button"
                                    disabled={isLoadingRow}
                                    onClick={() => handleRevoke(sub)}
                                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface disabled:opacity-50 cursor-pointer"
                                  >
                                    Revoke
                                  </button>
                                )}

                                {sub.bound_device_id && (
                                  <button
                                    type="button"
                                    disabled={isLoadingRow}
                                    onClick={() => handleResetDevice(sub)}
                                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface disabled:opacity-50 cursor-pointer"
                                    title="Unbind registered device"
                                  >
                                    Unbind
                                  </button>
                                )}

                                {sub.phone_whatsapp && (
                                  <a
                                    href={approveWhatsAppUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-[#10B981] hover:bg-surface"
                                  >
                                    WhatsApp
                                  </a>
                                )}

                                <button
                                  type="button"
                                  disabled={isLoadingRow}
                                  onClick={() => handleDelete(sub)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface disabled:opacity-50 cursor-pointer"
                                  title="Delete record"
                                  aria-label="Delete record"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: RESOURCES                                                    */}
        {/* =================================================================== */}
        {activeTab === "resources" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  Resource library
                </h2>
                <p className="text-sm text-muted-foreground mt-1 tabular-nums">
                  {uploadedResources.length} total ·{" "}
                  {uploadedResources.filter((r) => r.is_gated).length} subscribers only ·{" "}
                  {uploadedResources.filter((r) => !r.is_gated).length} free
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setUploadModalOpen(true)}
                className="h-10 rounded-lg bg-[#10B981] px-4 text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer self-start sm:self-auto"
              >
                <Plus size={16} className="mr-1.5" />
                Upload resource
              </Button>
            </div>

            {storageError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/70 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-red-900 dark:text-red-200 space-y-0.5">
                  <p className="font-semibold">Storage policy error: {storageError}</p>
                  <p className="text-red-800 dark:text-red-200/80">
                    Run the storage setup SQL in Supabase SQL Editor, then try uploading again.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(BMS_STORAGE_FIX_SQL);
                    toast.success("Storage SQL copied. Paste and run it in Supabase SQL Editor.");
                  }}
                  className="h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-3.5 shadow-none cursor-pointer shrink-0"
                >
                  <Copy size={14} className="mr-1.5" /> Copy storage SQL
                </Button>
              </div>
            )}

            {/* TOOLBAR */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="text"
                  placeholder="Search resources..."
                  value={resourceSearch}
                  onChange={(e) => setResourceSearch(e.target.value)}
                  className="h-10 rounded-lg bg-card pl-10 text-sm"
                />
              </div>

              <select
                value={resourceFilter}
                onChange={(e) => setResourceFilter(e.target.value)}
                aria-label="Filter resources"
                className="h-10 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="all">All files</option>
                <option value="uk-residency">U.K. PLAB</option>
                <option value="U.S. Residency">U.S. Residency</option>
                <option value="Australia AMC">Australia AMC</option>
                <option value="Canada CaRMS">Canada CaRMS</option>
                <option value="Postgraduate Training">Postgraduate Training</option>
                <option value="Ghana Residency">Ghana Residency</option>
                <option value="Exam">Exam Prep</option>
                <option value="CV">CV &amp; Interview</option>
                <option value="gated">Subscribers only</option>
                <option value="free">Free downloads</option>
              </select>
            </div>

            {/* RESOURCES TABLE */}
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {filteredResources.length === 0 ? (
                <div className="py-16 px-4 text-center">
                  <p className="text-base font-medium text-foreground">No resources found</p>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    Upload a PDF guide, checklist, or template to get started.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-surface/70 text-sm font-medium text-muted-foreground">
                        <th className="py-3.5 pl-5 pr-3 font-medium">Resource</th>
                        <th className="px-3 py-3.5 font-medium">Category</th>
                        <th className="px-3 py-3.5 font-medium">Access</th>
                        <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-sm">
                      {filteredResources.map((resItem) => (
                        <tr
                          key={resItem.id}
                          className="hover:bg-surface/40 transition-colors align-top"
                        >
                          <td className="py-4 pl-5 pr-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-medium text-foreground">
                                {resItem.title}
                              </span>
                              {resItem.is_primary_guide && (
                                <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-[#059669] dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-300">
                                  Primary
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-sm text-muted-foreground">
                              {resItem.filename}
                              {resItem.file_size ? ` · ${resItem.file_size}` : ""}
                            </div>
                          </td>

                          <td className="px-3 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-foreground">
                              {resItem.category}
                            </div>
                            <div className="mt-0.5 text-sm text-muted-foreground">
                              {resItem.resource_type}
                            </div>
                          </td>

                          <td className="px-3 py-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                              <span
                                className={`size-2.5 rounded-full ${
                                  resItem.is_gated ? "bg-[#10B981]" : "bg-muted-foreground/50"
                                }`}
                              />
                              {resItem.is_gated ? "Subscribers" : "Free"}
                            </span>
                          </td>

                          <td className="py-4 pl-3 pr-5">
                            <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={async () => {
                                  toast.loading("Preparing download...", {
                                    id: `res-dl-${resItem.id}`,
                                  });
                                  const ok = await triggerFileDownload(
                                    resItem.file_url,
                                    resItem.filename,
                                  );
                                  if (ok) {
                                    toast.success("Download started", {
                                      id: `res-dl-${resItem.id}`,
                                    });
                                  } else {
                                    toast.error("Download failed", {
                                      id: `res-dl-${resItem.id}`,
                                    });
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface cursor-pointer"
                              >
                                <Download size={14} /> Download
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditResource(resItem)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface cursor-pointer"
                              >
                                <Pencil size={14} /> Edit
                              </button>

                              {!resItem.is_primary_guide && (
                                <button
                                  type="button"
                                  onClick={() => handleSetPrimaryResource(resItem)}
                                  className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface cursor-pointer"
                                >
                                  Set primary
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleDeleteResource(resItem)}
                                className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface cursor-pointer"
                                title="Delete resource"
                                aria-label="Delete resource"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 3: LEADS & NEWSLETTER                                           */}
        {/* =================================================================== */}
        {activeTab === "leads" && (
          <div className="space-y-6">
            {/* UNIFIED 4-COLUMN KPI STRIP */}
            <div className="rounded-xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden">
              {(
                [
                  {
                    id: "contacts",
                    label: "Contact messages",
                    count: leads.contacts.length,
                    sub: "General & partnership",
                  },
                  {
                    id: "joins",
                    label: "Mentorship & Join",
                    count: leads.joins.length,
                    sub: "Applications",
                  },
                  {
                    id: "newsletter",
                    label: "Newsletter signups",
                    count: leads.newsletter.length,
                    sub: "Email subscribers",
                  },
                  {
                    id: "feedback",
                    label: "Site feedback",
                    count: leads.feedback.length,
                    sub: "Ratings & notes",
                  },
                ] as const
              ).map((kpi, idx) => {
                const isSelected = leadsSubTab === kpi.id;
                return (
                  <button
                    key={kpi.id}
                    type="button"
                    onClick={() => setLeadsSubTab(kpi.id)}
                    className={`p-5 sm:p-6 text-left transition-colors cursor-pointer ${
                      idx % 2 === 1 ? "border-l border-border lg:border-l-0" : ""
                    } ${isSelected ? "bg-emerald-50/50 dark:bg-emerald-950/30" : "hover:bg-surface/60"}`}
                  >
                    <p
                      className={`text-sm font-medium ${
                        isSelected ? "text-[#059669] dark:text-emerald-300" : "text-muted-foreground"
                      }`}
                    >
                      {kpi.label}
                    </p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                      {kpi.count}
                    </p>
                    <p className="mt-1.5 text-sm text-muted-foreground">{kpi.sub}</p>
                  </button>
                );
              })}
            </div>

            {/* TOOLBAR */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    placeholder={
                      leadsSubTab === "newsletter"
                        ? "Search emails..."
                        : "Search name, email, or message..."
                    }
                    value={leadsSearch}
                    onChange={(e) => setLeadsSearch(e.target.value)}
                    className="h-10 rounded-lg bg-card pl-10 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {leadsSubTab === "newsletter" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyNewsletterEmails}
                    className="h-10 rounded-lg border-border bg-card px-3.5 text-sm font-medium text-foreground shadow-none hover:bg-surface cursor-pointer"
                  >
                    <Copy size={14} className="mr-1.5" />
                    Copy all emails
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportLeadsCsv}
                  className="h-10 rounded-lg border-border bg-card px-3.5 text-sm font-medium text-foreground shadow-none hover:bg-surface cursor-pointer"
                >
                  <Download size={15} className="mr-1.5" />
                  Export CSV
                </Button>
              </div>
            </div>

            {/* LEADS TABLE */}
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {loading ? (
                <div className="flex items-center justify-center gap-2.5 py-16 text-base text-muted-foreground">
                  <RefreshCw size={17} className="animate-spin" />
                  Loading leads...
                </div>
              ) : leadsSubTab === "contacts" ? (
                filteredContacts.length === 0 ? (
                  <div className="py-16 px-4 text-center">
                    <p className="text-base font-medium text-foreground">No contact messages</p>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      Messages sent from the Contact page will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-surface/70 text-sm font-medium text-muted-foreground">
                          <th className="py-3.5 pl-5 pr-3 font-medium">Sender</th>
                          <th className="px-3 py-3.5 font-medium">Inquiry</th>
                          <th className="px-3 py-3.5 font-medium">Message</th>
                          <th className="px-3 py-3.5 font-medium">Date</th>
                          <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-sm">
                        {filteredContacts.map((c) => (
                          <tr
                            key={c.id}
                            className="hover:bg-surface/40 transition-colors align-top"
                          >
                            <td className="py-4 pl-5 pr-3 whitespace-nowrap">
                              <div className="text-base font-medium text-foreground">
                                {c.full_name}
                              </div>
                              <a
                                href={`mailto:${c.email}`}
                                className="mt-0.5 block text-sm text-muted-foreground hover:text-[#10B981]"
                              >
                                {c.email}
                              </a>
                            </td>
                            <td className="px-3 py-4 whitespace-nowrap">
                              <span className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium text-foreground">
                                {c.inquiry_type || "General"}
                              </span>
                            </td>
                            <td className="px-3 py-4 max-w-md text-sm text-foreground/90 whitespace-pre-wrap break-words">
                              {c.message}
                            </td>
                            <td className="px-3 py-4 whitespace-nowrap text-muted-foreground tabular-nums">
                              {new Date(c.created_at).toLocaleDateString()}
                            </td>
                            <td className="py-4 pl-3 pr-5">
                              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                                <a
                                  href={`mailto:${c.email}?subject=${encodeURIComponent(`Re: ${c.inquiry_type || "Your message to BMS"}`)}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface"
                                >
                                  <Mail size={14} /> Reply
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteLead(
                                      "contact_messages",
                                      c.id,
                                      `message from ${c.full_name}`,
                                    )
                                  }
                                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface cursor-pointer"
                                  title="Delete message"
                                  aria-label="Delete message"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : leadsSubTab === "joins" ? (
                filteredJoins.length === 0 ? (
                  <div className="py-16 px-4 text-center">
                    <p className="text-base font-medium text-foreground">
                      No join or mentorship applications
                    </p>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      Applications from Join BMS and Become a Mentor will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-surface/70 text-sm font-medium text-muted-foreground">
                          <th className="py-3.5 pl-5 pr-3 font-medium">Applicant</th>
                          <th className="px-3 py-3.5 font-medium">Role</th>
                          <th className="px-3 py-3.5 font-medium">Background</th>
                          <th className="px-3 py-3.5 font-medium">Interest &amp; goals</th>
                          <th className="px-3 py-3.5 font-medium">Date</th>
                          <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-sm">
                        {filteredJoins.map((j) => (
                          <tr
                            key={j.id}
                            className="hover:bg-surface/40 transition-colors align-top"
                          >
                            <td className="py-4 pl-5 pr-3 whitespace-nowrap">
                              <div className="text-base font-medium text-foreground">
                                {j.full_name}
                              </div>
                              <a
                                href={`mailto:${j.email}`}
                                className="mt-0.5 block text-sm text-muted-foreground hover:text-[#10B981]"
                              >
                                {j.email}
                              </a>
                            </td>
                            <td className="px-3 py-4 whitespace-nowrap">
                              <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-[#059669] dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 capitalize">
                                {j.role_type || "Member"}
                              </span>
                            </td>
                            <td className="px-3 py-4 min-w-[180px]">
                              <div className="font-medium text-foreground">
                                {j.organization || "—"}
                              </div>
                              <div className="mt-0.5 text-muted-foreground">
                                {[j.level_or_expertise, j.location].filter(Boolean).join(" · ") ||
                                  "—"}
                              </div>
                            </td>
                            <td className="px-3 py-4 max-w-sm">
                              {j.primary_interest && (
                                <div className="font-medium text-foreground">
                                  {j.primary_interest}
                                </div>
                              )}
                              {j.achieve_goals && (
                                <div className="mt-0.5 text-muted-foreground whitespace-pre-wrap break-words">
                                  {j.achieve_goals}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-4 whitespace-nowrap text-muted-foreground tabular-nums">
                              {new Date(j.created_at).toLocaleDateString()}
                            </td>
                            <td className="py-4 pl-3 pr-5">
                              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                                <a
                                  href={`mailto:${j.email}?subject=${encodeURIComponent(`Beyond Medical School — ${j.role_type || "Community"} Application`)}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface"
                                >
                                  <Mail size={14} /> Reply
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteLead(
                                      "join_submissions",
                                      j.id,
                                      `application from ${j.full_name}`,
                                    )
                                  }
                                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface cursor-pointer"
                                  title="Delete application"
                                  aria-label="Delete application"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : leadsSubTab === "newsletter" ? (
                filteredNewsletter.length === 0 ? (
                  <div className="py-16 px-4 text-center">
                    <p className="text-base font-medium text-foreground">No newsletter signups</p>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      Emails submitted in the footer newsletter form will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-surface/70 text-sm font-medium text-muted-foreground">
                          <th className="py-3.5 pl-5 pr-3 font-medium">Email</th>
                          <th className="px-3 py-3.5 font-medium">Subscribed</th>
                          <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-sm">
                        {filteredNewsletter.map((n) => (
                          <tr
                            key={n.id}
                            className="hover:bg-surface/40 transition-colors align-middle"
                          >
                            <td className="py-3.5 pl-5 pr-3 font-medium text-foreground">
                              {n.email}
                            </td>
                            <td className="px-3 py-3.5 whitespace-nowrap text-muted-foreground tabular-nums">
                              {new Date(n.created_at).toLocaleDateString()}
                            </td>
                            <td className="py-3.5 pl-3 pr-5">
                              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(n.email);
                                    toast.success("Email copied");
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface cursor-pointer"
                                >
                                  <Copy size={13} /> Copy
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteLead("newsletter_subscribers", n.id, n.email)
                                  }
                                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface cursor-pointer"
                                  title="Delete email"
                                  aria-label="Delete email"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : filteredFeedback.length === 0 ? (
                <div className="py-16 px-4 text-center">
                  <p className="text-base font-medium text-foreground">No site feedback yet</p>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    Ratings and comments submitted from the site will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-surface/70 text-sm font-medium text-muted-foreground">
                        <th className="py-3.5 pl-5 pr-3 font-medium">Rating</th>
                        <th className="px-3 py-3.5 font-medium">From</th>
                        <th className="px-3 py-3.5 font-medium">Feedback</th>
                        <th className="px-3 py-3.5 font-medium">Date</th>
                        <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-sm">
                      {filteredFeedback.map((f) => (
                        <tr key={f.id} className="hover:bg-surface/40 transition-colors align-top">
                          <td className="py-4 pl-5 pr-3 whitespace-nowrap font-semibold text-foreground tabular-nums">
                            {f.rating}/5
                          </td>
                          <td className="px-3 py-4 whitespace-nowrap">
                            <div className="font-medium text-foreground">{f.name || "Anonymous"}</div>
                            {f.email && (
                              <div className="text-muted-foreground">{f.email}</div>
                            )}
                          </td>
                          <td className="px-3 py-4 max-w-md whitespace-pre-wrap break-words text-foreground/90">
                            {f.feedback}
                          </td>
                          <td className="px-3 py-4 whitespace-nowrap text-muted-foreground tabular-nums">
                            {new Date(f.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-4 pl-3 pr-5 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteLead(
                                  "site_feedback",
                                  f.id,
                                  `feedback from ${f.name || "user"}`,
                                )
                              }
                              className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-surface cursor-pointer"
                              title="Delete feedback"
                              aria-label="Delete feedback"
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 4: PRICING & SETTINGS                                           */}
        {/* =================================================================== */}
        {activeTab === "settings" && (
          <form onSubmit={handleSaveSettings} className="space-y-9">
            {/* SECTION 1: PRICING REGULATION */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_1fr] lg:gap-8">
              <div>
                <h2 className="text-base font-semibold text-foreground">Pricing</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Set the exact GHS amount Paystack charges server-side and the label shown in the
                  checkout modal.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                {hasPriceMismatch && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-800/70 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-amber-900 dark:text-amber-200">
                    <span>Display labels do not match the Paystack GHS charge amounts.</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          subscription_price: syncLabelWithGhs(
                            prev.subscription_price,
                            prev.single_price_ghs || "",
                          ),
                          all_access_price: syncLabelWithGhs(
                            prev.all_access_price,
                            prev.all_access_price_ghs || "",
                          ),
                        }))
                      }
                      className="font-semibold text-amber-900 dark:text-amber-100 underline hover:no-underline cursor-pointer shrink-0 self-start sm:self-auto"
                    >
                      Sync labels
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <Label
                      htmlFor="single-charge-ghs"
                      className="text-sm font-medium text-foreground"
                    >
                      Single pathway charge (GHS)
                    </Label>
                    <Input
                      id="single-charge-ghs"
                      type="text"
                      inputMode="decimal"
                      placeholder="e.g. 200"
                      value={settingsForm.single_price_ghs ?? ""}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9.]/g, "");
                        setSettingsForm((prev) => ({
                          ...prev,
                          single_price_ghs: val,
                          subscription_price: val
                            ? syncLabelWithGhs(prev.subscription_price, val)
                            : prev.subscription_price,
                        }));
                      }}
                      className="h-11 rounded-lg text-base tabular-nums"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="all-charge-ghs"
                      className="text-sm font-medium text-foreground"
                    >
                      All-Access charge (GHS)
                    </Label>
                    <Input
                      id="all-charge-ghs"
                      type="text"
                      inputMode="decimal"
                      placeholder="e.g. 320"
                      value={settingsForm.all_access_price_ghs ?? ""}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9.]/g, "");
                        setSettingsForm((prev) => ({
                          ...prev,
                          all_access_price_ghs: val,
                          all_access_price: val
                            ? syncLabelWithGhs(prev.all_access_price, val)
                            : prev.all_access_price,
                        }));
                      }}
                      className="h-11 rounded-lg text-base tabular-nums"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="single-display-label"
                      className="text-sm font-medium text-foreground"
                    >
                      Single pathway display label
                    </Label>
                    <Input
                      id="single-display-label"
                      value={settingsForm.subscription_price}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, subscription_price: e.target.value })
                      }
                      placeholder="GHS 200"
                      className="h-11 rounded-lg text-base"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="all-display-label"
                      className="text-sm font-medium text-foreground"
                    >
                      All-Access display label
                    </Label>
                    <Input
                      id="all-display-label"
                      value={settingsForm.all_access_price || ""}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, all_access_price: e.target.value })
                      }
                      placeholder="GHS 320"
                      className="h-11 rounded-lg text-base"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Paystack will charge{" "}
                    <strong className="text-foreground">
                      GHS {settingsForm.single_price_ghs || "—"}
                    </strong>{" "}
                    (Single) ·{" "}
                    <strong className="text-foreground">
                      GHS {settingsForm.all_access_price_ghs || "—"}
                    </strong>{" "}
                    (All-Access)
                  </p>
                  <Button
                    type="button"
                    onClick={handleSavePricing}
                    disabled={savingPricing}
                    className="h-10 rounded-lg bg-[#10B981] px-5 text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer shrink-0"
                  >
                    {savingPricing ? "Saving pricing..." : "Save pricing"}
                  </Button>
                </div>
              </div>
            </section>

            {/* SECTION 2: ACCESS & SECURITY */}
            <section className="grid grid-cols-1 gap-5 border-t border-border pt-9 lg:grid-cols-[280px_1fr] lg:gap-8">
              <div>
                <h2 className="text-base font-semibold text-foreground">Access &amp; security</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Control device binding rules and update the admin portal passcode.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card divide-y divide-border">
                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-base font-medium text-foreground">Single-device binding</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      {settings.enable_device_binding === "true"
                        ? "On — each subscription locks to the first device that accesses it."
                        : "Off — subscribers can access their guides across multiple devices."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleDeviceBinding}
                      className={`h-9 rounded-lg border px-3.5 text-sm font-medium transition-colors cursor-pointer ${
                        settings.enable_device_binding === "true"
                          ? "border-[#10B981] bg-emerald-50 text-[#059669] dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-300"
                          : "border-border bg-card text-foreground hover:bg-surface"
                      }`}
                    >
                      {settings.enable_device_binding === "true" ? "Turn off" : "Turn on"}
                    </button>
                    <button
                      type="button"
                      onClick={handleUnbindAllDevices}
                      className="h-9 rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-surface cursor-pointer"
                    >
                      Unbind all
                    </button>
                  </div>
                </div>

                <div className="p-6 space-y-2">
                  <Label
                    htmlFor="admin-new-passcode"
                    className="text-sm font-medium text-foreground"
                  >
                    New admin passcode (leave blank to keep current)
                  </Label>
                  <Input
                    id="admin-new-passcode"
                    type="password"
                    placeholder="••••••••"
                    value={settingsForm.admin_passcode}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, admin_passcode: e.target.value })
                    }
                    className="h-11 max-w-sm rounded-lg text-base"
                  />
                </div>
              </div>
            </section>

            {/* SECTION 3: SUPPORT CONTACT */}
            <section className="grid grid-cols-1 gap-5 border-t border-border pt-9 lg:grid-cols-[280px_1fr] lg:gap-8">
              <div>
                <h2 className="text-base font-semibold text-foreground">Support contact</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Optional WhatsApp number and pre-filled message used by &ldquo;Need help?&rdquo;
                  links.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                <div className="space-y-2">
                  <Label
                    htmlFor="support-whatsapp"
                    className="text-sm font-medium text-foreground"
                  >
                    WhatsApp number (with country code)
                  </Label>
                  <div className="flex items-center gap-2.5 max-w-md">
                    <Input
                      id="support-whatsapp"
                      value={settingsForm.whatsapp_number}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, whatsapp_number: e.target.value })
                      }
                      placeholder="+233240000000"
                      className="h-11 rounded-lg text-base font-mono"
                    />
                    <a
                      href={`https://wa.me/${settingsForm.whatsapp_number.replace(/[^0-9]/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-surface"
                    >
                      Test <ExternalLink size={14} />
                    </a>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="support-template"
                    className="text-sm font-medium text-foreground"
                  >
                    Default message template (supports &#123;code&#125;, &#123;email&#125;,
                    &#123;name&#125;)
                  </Label>
                  <textarea
                    id="support-template"
                    rows={3}
                    value={settingsForm.whatsapp_default_message}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, whatsapp_default_message: e.target.value })
                    }
                    className="w-full rounded-lg border border-border bg-card p-3.5 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Preview:{" "}
                    {(() => {
                      const textParam = buildWhatsAppLink(
                        settingsForm.whatsapp_number,
                        settingsForm.whatsapp_default_message,
                        {
                          code: "BMS-8391",
                          email: "student@example.com",
                          name: "Dr. Ama Mensah",
                        },
                      ).split("text=")[1];
                      return textParam
                        ? decodeURIComponent(textParam)
                        : settingsForm.whatsapp_default_message;
                    })()}
                  </p>
                </div>
              </div>
            </section>

            {/* SECTION 4: PRIMARY PATHWAY PDFs */}
            <section className="grid grid-cols-1 gap-5 border-t border-border pt-9 lg:grid-cols-[280px_1fr] lg:gap-8">
              <div>
                <h2 className="text-base font-semibold text-foreground">Primary pathway PDFs</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Upload or swap the official guide linked from each pathway page.
                </p>
              </div>

              <div className="space-y-3">
                {storageError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/70 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-sm text-red-900 dark:text-red-200">
                      Storage error: <strong>{storageError}</strong>
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(BMS_STORAGE_FIX_SQL);
                        toast.success("Storage SQL copied. Paste and run it in Supabase.");
                      }}
                      className="h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm px-3.5 shadow-none cursor-pointer"
                    >
                      <Copy size={14} className="mr-1.5" /> Copy storage SQL
                    </Button>
                  </div>
                )}

                <div className="rounded-xl border border-border bg-card divide-y divide-border">
                  {primaryGuideRows.map((guide) => (
                    <div key={guide.id} className="p-5 sm:p-6 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-base font-medium text-foreground">{guide.label}</div>
                          <div className="mt-0.5 text-sm text-muted-foreground truncate">
                            {guide.currentUrl ? guide.currentFilename : "No file uploaded"}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {guide.currentUrl && (
                            <button
                              type="button"
                              onClick={async () => {
                                toast.loading(`Downloading ${guide.label}...`, {
                                  id: `admin-dl-${guide.id}`,
                                });
                                const ok = await triggerFileDownload(
                                  guide.currentUrl || "",
                                  guide.currentFilename,
                                  guide.pathwayId,
                                );
                                if (ok) {
                                  toast.success("Download started", {
                                    id: `admin-dl-${guide.id}`,
                                  });
                                } else {
                                  toast.error("Download failed", { id: `admin-dl-${guide.id}` });
                                }
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-surface cursor-pointer"
                            >
                              <Download size={14} /> Download
                            </button>
                          )}

                          <input
                            type="file"
                            id={guide.inputId}
                            accept=".pdf"
                            onChange={guide.onUpload}
                            disabled={guide.uploading}
                            className="sr-only"
                          />
                          <label
                            htmlFor={guide.inputId}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-surface cursor-pointer"
                          >
                            <Upload size={14} />
                            {guide.uploading
                              ? "Uploading..."
                              : guide.currentUrl
                                ? "Replace PDF"
                                : "Upload PDF"}
                          </label>
                        </div>
                      </div>

                      <Input
                        type="text"
                        placeholder="Optional storage or external PDF URL (https://...)"
                        value={guide.formUrl}
                        onChange={(e) => guide.onFormUrlChange(e.target.value)}
                        className="h-10 rounded-lg text-sm font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* SAVE BAR */}
            <div className="flex justify-end border-t border-border pt-6">
              <Button
                type="submit"
                disabled={savingSettings}
                className="h-11 rounded-lg bg-[#10B981] px-6 text-base font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
              >
                {savingSettings ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        )}

        {/* CONFIRMATION DIALOG */}
        {confirmDialog && (
          <AlertDialog
            open={confirmDialog.isOpen}
            onOpenChange={(open) => {
              if (!open && !confirmDialog.isLoading) {
                setConfirmDialog(null);
              }
            }}
          >
            <AlertDialogContent className="max-w-md rounded-xl border border-border bg-card text-foreground shadow-lg">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-xl font-semibold text-foreground">
                  {confirmDialog.title}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                  {confirmDialog.description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:gap-2 mt-4">
                <AlertDialogCancel
                  disabled={confirmDialog.isLoading}
                  onClick={() => setConfirmDialog(null)}
                  className="h-10 rounded-lg border-border bg-card text-foreground hover:bg-surface text-sm font-medium shadow-none"
                >
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={confirmDialog.isLoading}
                  onClick={async (e) => {
                    e.preventDefault();
                    if (confirmDialog.action) {
                      setConfirmDialog((prev) => (prev ? { ...prev, isLoading: true } : null));
                      try {
                        await confirmDialog.action();
                      } finally {
                        setConfirmDialog(null);
                      }
                    }
                  }}
                  className={`h-10 rounded-lg px-4 text-sm font-semibold text-white shadow-none ${
                    confirmDialog.variant === "danger"
                      ? "bg-destructive hover:bg-destructive/90"
                      : confirmDialog.variant === "warning"
                        ? "bg-amber-600 hover:bg-amber-700"
                        : "bg-[#10B981] hover:bg-[#059669]"
                  }`}
                >
                  {confirmDialog.isLoading ? "Processing..." : confirmDialog.confirmLabel}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        {/* MANUAL GRANT ACCESS DIALOG */}
        <Dialog open={grantOpen} onOpenChange={setGrantOpen}>
          <DialogContent className="max-w-[440px] rounded-xl border border-border bg-card p-6 text-foreground shadow-lg">
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="text-xl font-semibold tracking-tight text-foreground">
                Grant access
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                Manually unlock a pathway for a scholarship or offline payment.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleGrantAccess} className="space-y-4 mt-3">
              <div className="space-y-2">
                <Label htmlFor="grant-phone" className="text-sm font-medium text-foreground">
                  Mobile number
                </Label>
                <Input
                  id="grant-phone"
                  type="tel"
                  placeholder="024 123 4567"
                  required
                  value={grantPhone}
                  onChange={(e) => {
                    setGrantPhone(e.target.value);
                    if (grantError) setGrantError(null);
                  }}
                  className="h-11 rounded-lg text-base"
                />
                {grantError && <p className="text-sm text-destructive">{grantError}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="grant-pathway" className="text-sm font-medium text-foreground">
                  Plan
                </Label>
                <select
                  id="grant-pathway"
                  value={grantPathway}
                  onChange={(e) => setGrantPathway(e.target.value)}
                  className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all-pathways">All-Access Pass</option>
                  <option value="us-residency">U.S. Residency (USMLE)</option>
                  <option value="uk-residency">U.K. PLAB</option>
                  <option value="australia-residency">Australia AMC</option>
                  <option value="canada-residency">Canada CaRMS</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="grant-name" className="text-sm font-medium text-foreground">
                  Name (optional)
                </Label>
                <Input
                  id="grant-name"
                  placeholder="Dr. Ama Mensah"
                  value={grantName}
                  onChange={(e) => setGrantName(e.target.value)}
                  className="h-11 rounded-lg text-base"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="grant-note" className="text-sm font-medium text-foreground">
                  Note (optional)
                </Label>
                <Input
                  id="grant-note"
                  placeholder="Scholarship / Offline MoMo"
                  value={grantNote}
                  onChange={(e) => setGrantNote(e.target.value)}
                  className="h-11 rounded-lg text-base"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setGrantOpen(false)}
                  className="h-10 rounded-lg border-border bg-card text-foreground hover:bg-surface text-sm font-medium shadow-none cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={grantSubmitting}
                  className="h-10 rounded-lg bg-[#10B981] px-4 text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
                >
                  {grantSubmitting ? "Granting..." : "Grant access"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* UPLOAD RESOURCE DIALOG */}
        <Dialog open={uploadModalOpen} onOpenChange={setUploadModalOpen}>
          <DialogContent className="max-w-lg rounded-xl border border-border bg-card p-6 text-foreground shadow-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="text-xl font-semibold tracking-tight text-foreground">
                Upload resource
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                Add a PDF guide, checklist, or template to the library.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateResource} className="space-y-4 mt-3">
              <div className="space-y-2">
                <Label
                  htmlFor="admin-new-resource-file"
                  className="text-sm font-medium text-foreground"
                >
                  File (.pdf, .docx, .xlsx, .zip)
                </Label>
                <input
                  type="file"
                  id="admin-new-resource-file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setSelectedResourceFile(file);
                    if (file && !newResourceForm.title) {
                      const cleanName = file.name
                        .replace(/\.[^/.]+$/, "")
                        .replace(/[-_]/g, " ")
                        .replace(/\b\w/g, (c) => c.toUpperCase());
                      setNewResourceForm((prev) => ({ ...prev, title: cleanName }));
                    }
                  }}
                  disabled={uploadingResource}
                  className="w-full rounded-lg border border-border bg-card p-2 text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-[#10B981] file:px-3.5 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-[#059669] file:cursor-pointer"
                />
                {selectedResourceFile && (
                  <p className="text-sm text-muted-foreground">
                    {selectedResourceFile.name} ({Math.round(selectedResourceFile.size / 1024)} KB)
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-res-title" className="text-sm font-medium text-foreground">
                  Title
                </Label>
                <Input
                  id="new-res-title"
                  placeholder="USMLE Step 1 Study Schedule"
                  value={newResourceForm.title}
                  onChange={(e) =>
                    setNewResourceForm({ ...newResourceForm, title: e.target.value })
                  }
                  className="h-11 rounded-lg text-base"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-2">
                  <Label htmlFor="new-res-category" className="text-sm font-medium text-foreground">
                    Category
                  </Label>
                  <select
                    id="new-res-category"
                    value={newResourceForm.category}
                    onChange={(e) => {
                      const val = e.target.value;
                      const autoPathway =
                        val === "U.K. PLAB"
                          ? "uk-residency"
                          : val === "U.S. Residency"
                            ? "us-residency"
                            : val === "Australia AMC"
                              ? "australia-residency"
                              : newResourceForm.pathway_id;
                      setNewResourceForm({
                        ...newResourceForm,
                        category: val,
                        pathway_id: autoPathway,
                      });
                    }}
                    className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="U.K. PLAB">U.K. PLAB</option>
                    <option value="U.S. Residency">U.S. Residency</option>
                    <option value="Australia AMC">Australia AMC</option>
                    <option value="Canada CaRMS">Canada CaRMS</option>
                    <option value="Ghana Residency">Ghana Residency</option>
                    <option value="Exam Preparation">Exam Preparation</option>
                    <option value="CV & Interview">CV &amp; Interview</option>
                    <option value="Research & Publications">Research &amp; Publications</option>
                    <option value="Postgraduate Training">Postgraduate Training</option>
                    <option value="Scholarships & Funding">Scholarships &amp; Funding</option>
                    <option value="General Resources">General Resources</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="new-res-pathway" className="text-sm font-medium text-foreground">
                    Target pathway
                  </Label>
                  <select
                    id="new-res-pathway"
                    value={newResourceForm.pathway_id}
                    onChange={(e) =>
                      setNewResourceForm({ ...newResourceForm, pathway_id: e.target.value })
                    }
                    className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="uk-residency">U.K. PLAB</option>
                    <option value="uk-postgraduate">UK Postgraduate</option>
                    <option value="us-residency">U.S. Residency</option>
                    <option value="australia-residency">Australia AMC</option>
                    <option value="canada-residency">Canada CaRMS</option>
                    <option value="all-pathways">All Pathways</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-res-type" className="text-sm font-medium text-foreground">
                  Resource type
                </Label>
                <select
                  id="new-res-type"
                  value={newResourceForm.resource_type}
                  onChange={(e) =>
                    setNewResourceForm({ ...newResourceForm, resource_type: e.target.value })
                  }
                  className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="Complete Guide">Complete Guide</option>
                  <option value="Checklist">Checklist</option>
                  <option value="Template">Template</option>
                  <option value="Workbook">Workbook</option>
                  <option value="Roadmap">Roadmap</option>
                  <option value="Cheatsheet">Cheatsheet</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-res-desc" className="text-sm font-medium text-foreground">
                  Description (optional)
                </Label>
                <textarea
                  id="new-res-desc"
                  rows={2}
                  placeholder="Short description for students..."
                  value={newResourceForm.description}
                  onChange={(e) =>
                    setNewResourceForm({ ...newResourceForm, description: e.target.value })
                  }
                  className="w-full rounded-lg border border-border bg-card p-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-res-url" className="text-sm font-medium text-foreground">
                  Or direct file URL (optional)
                </Label>
                <Input
                  id="new-res-url"
                  type="url"
                  placeholder="https://..."
                  value={newResourceForm.direct_url}
                  onChange={(e) =>
                    setNewResourceForm({ ...newResourceForm, direct_url: e.target.value })
                  }
                  className="h-10 rounded-lg text-sm font-mono"
                />
              </div>

              <div className="space-y-3 rounded-lg border border-border bg-surface/60 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-6">
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                    <input
                      type="radio"
                      name="access_level"
                      checked={newResourceForm.is_gated}
                      onChange={() => setNewResourceForm({ ...newResourceForm, is_gated: true })}
                      className="accent-[#10B981]"
                    />
                    Subscribers only
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                    <input
                      type="radio"
                      name="access_level"
                      checked={!newResourceForm.is_gated}
                      onChange={() => setNewResourceForm({ ...newResourceForm, is_gated: false })}
                      className="accent-[#10B981]"
                    />
                    Free download
                  </label>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={newResourceForm.is_primary_guide}
                    onChange={(e) =>
                      setNewResourceForm({
                        ...newResourceForm,
                        is_primary_guide: e.target.checked,
                      })
                    }
                    className="accent-[#10B981]"
                  />
                  Set as primary guide for {formatPathwayLabel(newResourceForm.pathway_id)}
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setUploadModalOpen(false)}
                  className="h-10 rounded-lg border-border bg-card text-foreground hover:bg-surface text-sm font-medium shadow-none cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={uploadingResource}
                  className="h-10 rounded-lg bg-[#10B981] px-4 text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
                >
                  {uploadingResource ? "Uploading..." : "Upload resource"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* EDIT RESOURCE DIALOG */}
        <Dialog
          open={Boolean(editingResource)}
          onOpenChange={(open) => {
            if (!open) setEditingResource(null);
          }}
        >
          <DialogContent className="max-w-lg rounded-xl border border-border bg-card p-6 text-foreground shadow-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="text-xl font-semibold tracking-tight text-foreground">
                Edit resource
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                Update details or access gating without re-uploading the PDF.
              </DialogDescription>
            </DialogHeader>

            {editingResource && (
              <form onSubmit={handleSaveResourceEdit} className="space-y-4 mt-3">
                <div className="rounded-lg border border-border bg-surface/70 px-3.5 py-2.5 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{editingResource.filename}</span>
                  {editingResource.file_size ? ` · ${editingResource.file_size}` : ""}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-res-title" className="text-sm font-medium text-foreground">
                    Title
                  </Label>
                  <Input
                    id="edit-res-title"
                    value={editResourceForm.title}
                    onChange={(e) =>
                      setEditResourceForm({ ...editResourceForm, title: e.target.value })
                    }
                    className="h-11 rounded-lg text-base"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-2">
                    <Label
                      htmlFor="edit-res-category"
                      className="text-sm font-medium text-foreground"
                    >
                      Category
                    </Label>
                    <select
                      id="edit-res-category"
                      value={editResourceForm.category}
                      onChange={(e) =>
                        setEditResourceForm({ ...editResourceForm, category: e.target.value })
                      }
                      className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="U.K. PLAB">U.K. PLAB</option>
                      <option value="U.S. Residency">U.S. Residency</option>
                      <option value="Australia AMC">Australia AMC</option>
                      <option value="Canada CaRMS">Canada CaRMS</option>
                      <option value="Postgraduate Training">Postgraduate Training</option>
                      <option value="Ghana Residency">Ghana Residency</option>
                      <option value="Exam Preparation">Exam Preparation</option>
                      <option value="CV & Interview">CV &amp; Interview</option>
                      <option value="Research & Publications">Research &amp; Publications</option>
                      <option value="Scholarships & Funding">Scholarships &amp; Funding</option>
                      <option value="General Resources">General Resources</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="edit-res-pathway"
                      className="text-sm font-medium text-foreground"
                    >
                      Target pathway
                    </Label>
                    <select
                      id="edit-res-pathway"
                      value={editResourceForm.pathway_id}
                      onChange={(e) =>
                        setEditResourceForm({ ...editResourceForm, pathway_id: e.target.value })
                      }
                      className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="uk-residency">U.K. PLAB</option>
                      <option value="uk-postgraduate">UK Postgraduate</option>
                      <option value="us-residency">U.S. Residency</option>
                      <option value="australia-residency">Australia AMC</option>
                      <option value="canada-residency">Canada CaRMS</option>
                      <option value="all-pathways">All Pathways</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-res-type" className="text-sm font-medium text-foreground">
                    Resource type
                  </Label>
                  <select
                    id="edit-res-type"
                    value={editResourceForm.resource_type}
                    onChange={(e) =>
                      setEditResourceForm({ ...editResourceForm, resource_type: e.target.value })
                    }
                    className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="Complete Guide">Complete Guide</option>
                    <option value="Checklist">Checklist</option>
                    <option value="Template">Template</option>
                    <option value="Workbook">Workbook</option>
                    <option value="Roadmap">Roadmap</option>
                    <option value="Cheatsheet">Cheatsheet</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-res-desc" className="text-sm font-medium text-foreground">
                    Description (optional)
                  </Label>
                  <textarea
                    id="edit-res-desc"
                    rows={3}
                    placeholder="Short description for students..."
                    value={editResourceForm.description}
                    onChange={(e) =>
                      setEditResourceForm({ ...editResourceForm, description: e.target.value })
                    }
                    className="w-full rounded-lg border border-border bg-card p-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>

                <div className="rounded-lg border border-border bg-surface/60 p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-6">
                    <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                      <input
                        type="radio"
                        name="edit_access_level"
                        checked={editResourceForm.is_gated}
                        onChange={() =>
                          setEditResourceForm({ ...editResourceForm, is_gated: true })
                        }
                        className="accent-[#10B981]"
                      />
                      Subscribers only
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                      <input
                        type="radio"
                        name="edit_access_level"
                        checked={!editResourceForm.is_gated}
                        onChange={() =>
                          setEditResourceForm({ ...editResourceForm, is_gated: false })
                        }
                        className="accent-[#10B981]"
                      />
                      Free download
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingResource(null)}
                    className="h-10 rounded-lg border-border bg-card text-foreground hover:bg-surface text-sm font-medium shadow-none cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={savingResourceEdit}
                    className="h-10 rounded-lg bg-[#10B981] px-4 text-sm font-semibold text-white shadow-none hover:bg-[#059669] cursor-pointer"
                  >
                    {savingResourceEdit ? "Saving..." : "Save changes"}
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
