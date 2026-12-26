import React, { useState, useEffect, useMemo } from "react";
import {
  CheckCircle2,
  Clock,
  XCircle,
  MessageSquare,
  Search,
  RefreshCw,
  Lock,
  Unlock,
  ShieldCheck,
  Smartphone,
  CreditCard,
  Settings,
  Users,
  Eye,
  EyeOff,
  ExternalLink,
  Trash2,
  ArrowRight,
  LogOut,
  Send,
  AlertTriangle,
  Copy,
  FileText,
  Upload,
  Plus,
  Star,
  FileCheck,
  Check,
  FolderOpen,
  BookOpen,
  Globe,
  Layers,
  Download,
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
  deleteUploadedResource,
  setPrimaryResource,
  triggerFileDownload,
  verifyAdminPasscode,
  getStoredAdminPasscode,
  setStoredAdminPasscode,
  type PathwaySubscription,
  type BmsSiteSettings,
  type BmsResourceItem,
  DEFAULT_SETTINGS,
} from "@/lib/subscriptions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export function AdminSubscriptionsDashboard() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState("");

  const [activeTab, setActiveTab] = useState<"subscriptions" | "resources" | "settings">(
    "subscriptions",
  );
  const [subscriptions, setSubscriptions] = useState<PathwaySubscription[]>([]);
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
    "all" | "all-pathways" | "us-residency" | "uk-residency" | "australia-residency" | "canada-residency"
  >("all");

  // Editable settings form state
  const [settingsForm, setSettingsForm] = useState<BmsSiteSettings>(DEFAULT_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadingUkPdf, setUploadingUkPdf] = useState(false);
  const [uploadingAusPdf, setUploadingAusPdf] = useState(false);
  const [uploadingCanPdf, setUploadingCanPdf] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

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
      const [fetchedSettings, fetchedSubs, dbCheck, fetchedResources] = await Promise.all([
        getSiteSettings(),
        getAllSubscriptions(),
        checkDatabaseSetup(),
        getAllUploadedResources(),
      ]);
      setSettings(fetchedSettings);
      setSettingsForm(fetchedSettings);
      setSubscriptions(fetchedSubs);
      setUploadedResources(fetchedResources);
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
      const [fetchedSettings, fetchedSubs, dbCheck, fetchedResources] = await Promise.all([
        getSiteSettings(),
        getAllSubscriptions(),
        checkDatabaseSetup(),
        getAllUploadedResources(),
      ]);
      setSettings(fetchedSettings);
      setSettingsForm(fetchedSettings);
      setSubscriptions(fetchedSubs);
      setUploadedResources(fetchedResources);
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
    setSavingSettings(true);

    try {
      const cleanSingleGhs = (settingsForm.single_price_ghs || "350").replace(/[^0-9.]/g, "") || "350";
      const cleanAllGhs = (settingsForm.all_access_price_ghs || "550").replace(/[^0-9.]/g, "") || "550";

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
    return {
      all: subscriptions.length,
      pending: subscriptions.filter((s) => s.status === "pending").length,
      approved: subscriptions.filter((s) => s.status === "approved").length,
      rejected: subscriptions.filter((s) => s.status === "rejected").length,
      allAccess: subscriptions.filter(
        (s) => s.pathway_id === "all-pathways" || s.pathway_id === "all",
      ).length,
      us: subscriptions.filter(
        (s) => s.pathway_id === "us-residency" || s.pathway_id === "usmle",
      ).length,
      uk: subscriptions.filter(
        (s) => s.pathway_id === "uk-residency" || s.pathway_id === "uk-plab",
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

  // ---------------------------------------------------------------------------
  // RENDER: LOGIN FORM
  // ---------------------------------------------------------------------------
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-stone-900 text-stone-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-stone-950 border border-stone-800 rounded-2xl p-7 sm:p-9 shadow-2xl">
          <div className="flex items-center justify-center mb-6">
            <div className="size-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-inner">
              <ShieldCheck className="size-8" />
            </div>
          </div>

          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-800/50 mb-3">
              <Lock size={12} /> Restricted Admin Portal
            </div>
            <h1 className="text-2xl font-black text-white tracking-tight">BMS Pathways Admin</h1>
            <p className="text-xs text-stone-400 mt-1">
              Enter your admin passcode to manage subscriptions and WhatsApp settings.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label className="text-xs font-bold text-stone-300">Admin Passcode</Label>
              <div className="relative mt-1.5">
                <Input
                  type={showPasscode ? "text" : "password"}
                  placeholder="Enter admin passcode"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="bg-stone-900 border-stone-700 text-white placeholder:text-stone-500 pr-10 focus:border-emerald-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode(!showPasscode)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                >
                  {showPasscode ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {authError && (
                <p className="text-xs text-rose-400 mt-2 font-medium flex items-center gap-1">
                  <AlertTriangle size={12} /> {authError}
                </p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold h-11 rounded-xl transition-all shadow-lg shadow-emerald-950/50"
            >
              Unlock Dashboard <ArrowRight className="ml-2 size-4" />
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-stone-800/80 text-center text-xs text-stone-500">
            <div>Protected area for Beyond Medical School administrators.</div>
            <div className="mt-2.5">
              <a
                href="/"
                className="text-stone-400 hover:text-emerald-400 transition-colors inline-flex items-center gap-1 font-medium"
              >
                &larr; Back to public website
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // RENDER: AUTHENTICATED DASHBOARD
  // ---------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 pb-20">
      {/* TOP BAR */}
      <header className="border-b border-stone-800/80 bg-stone-900/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-black">
              BMS
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-white text-base tracking-tight">
                  Pathways Administration
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Live
                </span>
              </div>
              <p className="text-xs text-stone-400 hidden sm:block">
                Manage WhatsApp verifications, pricing & member access
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-800/70 text-stone-300 hover:text-white hover:bg-stone-700 text-xs font-semibold transition-colors"
            >
              <ExternalLink size={13} />
              <span className="hidden sm:inline">View Website</span>
            </a>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              className="border-stone-700 bg-stone-800 text-stone-300 hover:text-white hover:bg-stone-700 text-xs font-semibold"
            >
              <RefreshCw size={13} className={`mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="text-stone-400 hover:text-rose-400 hover:bg-rose-950/20 text-xs"
            >
              <LogOut size={14} className="mr-1.5" />
              Exit
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {/* DATABASE TABLE MISSING BANNER */}
        {missingTables.length > 0 && (
          <div className="bg-amber-950/80 border border-amber-500/50 rounded-2xl p-5 sm:p-6 mb-8 text-amber-200 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="size-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h4 className="text-base font-black text-white">
                    Setup Required: Database Tables Missing in Supabase
                  </h4>
                  <p className="text-xs text-amber-200/90 mt-1 max-w-2xl leading-relaxed">
                    The tables <code>public.bms_settings</code> and{" "}
                    <code>public.pathway_subscriptions</code> have not been created yet in your
                    Supabase project. Settings cannot be saved and subscription requests cannot be
                    stored until this SQL script is executed.
                  </p>
                  <p className="text-xs text-amber-300 font-semibold mt-2">
                    How to fix: Click &ldquo;Copy SQL Script&rdquo; below &rarr; Open your Supabase
                    SQL Editor &rarr; Paste &amp; click &ldquo;Run&rdquo;.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
                <Button
                  onClick={() => {
                    navigator.clipboard.writeText(BMS_DATABASE_SETUP_SQL);
                    toast.success("SQL script copied! Now paste & run in Supabase SQL Editor.");
                  }}
                  className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs h-10 px-4 rounded-xl shadow-xs cursor-pointer"
                >
                  <Copy size={14} className="mr-1.5" />
                  Copy SQL Script
                </Button>
                <a
                  href="https://supabase.com/dashboard/project/_/sql"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-200 border border-stone-700 transition-colors h-10"
                >
                  Open Supabase <ExternalLink size={12} />
                </a>
              </div>
            </div>
          </div>
        )}

        {/* METRICS ROW */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {/* Card 1: Total */}
          <div className="bg-stone-900 border border-stone-800 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Total Inquiries</span>
              <Users size={16} className="text-stone-400" />
            </div>
            <div className="text-3xl font-black text-white">{counts.all}</div>
            <div className="text-xs text-stone-400 mt-1">Submitted pathway requests</div>
          </div>

          {/* Card 2: Pending */}
          <div className="bg-stone-900 border border-amber-900/50 rounded-2xl p-5 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-xl pointer-events-none" />
            <div className="flex items-center justify-between text-amber-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Needs Confirmation</span>
              <Clock size={16} className="text-amber-400" />
            </div>
            <div className="text-3xl font-black text-amber-300">{counts.pending}</div>
            <div className="text-xs text-amber-200/70 mt-1">Awaiting WhatsApp payment check</div>
          </div>

          {/* Card 3: Approved */}
          <div className="bg-stone-900 border border-emerald-900/50 rounded-2xl p-5 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl pointer-events-none" />
            <div className="flex items-center justify-between text-emerald-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Approved Members</span>
              <CheckCircle2 size={16} className="text-emerald-400" />
            </div>
            <div className="text-3xl font-black text-emerald-300">{counts.approved}</div>
            <div className="text-xs text-emerald-200/70 mt-1">
              Active full roadmap & guide access
            </div>
          </div>

          {/* Card 4: WhatsApp Active Number */}
          <div className="bg-stone-900 border border-stone-800 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Admin WhatsApp</span>
              <Smartphone size={16} className="text-emerald-400" />
            </div>
            <div className="text-lg font-mono font-bold text-white truncate">
              {settings.whatsapp_number || "Not Set"}
            </div>
            <a
              href={`https://wa.me/${settings.whatsapp_number.replace(/[^0-9]/g, "")}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 mt-1 font-semibold"
            >
              Test WhatsApp link <ExternalLink size={11} />
            </a>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div className="flex items-center gap-2 border-b border-stone-800 mb-6 pb-2">
          <button
            onClick={() => setActiveTab("subscriptions")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer ${
              activeTab === "subscriptions"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm"
                : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            <Users size={16} />
            Subscription Requests
            <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-stone-800 text-stone-300">
              {counts.all}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("resources")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer ${
              activeTab === "resources"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm"
                : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            <FolderOpen size={16} />
            Resource Library & Uploads
            <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-stone-800 text-stone-300">
              {uploadedResources.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("settings")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer ${
              activeTab === "settings"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm"
                : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            <Settings size={16} />
            WhatsApp & Gateway Settings
          </button>
        </div>

        {/* TAB 1: SUBSCRIPTION REQUESTS */}
        {activeTab === "subscriptions" && (
          <div className="space-y-4">
            {/* SEARCH AND FILTER BAR */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                {/* Search */}
                <div className="relative flex-1 max-w-md">
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
                  />
                  <Input
                    placeholder="Search by student name, email, phone, or BMS code..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-stone-950 border-stone-800 pl-10 text-xs sm:text-sm text-white placeholder:text-stone-500 rounded-xl"
                  />
                </div>

                {/* Status Filter Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setStatusFilter("all")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      statusFilter === "all"
                        ? "bg-stone-700 text-white"
                        : "bg-stone-800 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    All ({counts.all})
                  </button>
                  <button
                    onClick={() => setStatusFilter("pending")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      statusFilter === "pending"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-stone-800 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    Pending ({counts.pending})
                  </button>
                  <button
                    onClick={() => setStatusFilter("approved")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      statusFilter === "approved"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "bg-stone-800 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    Approved ({counts.approved})
                  </button>
                  <button
                    onClick={() => setStatusFilter("rejected")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      statusFilter === "rejected"
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        : "bg-stone-800 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    Rejected ({counts.rejected})
                  </button>
                </div>
              </div>

              {/* Pathway Tier Filter */}
              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-stone-800/80">
                <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider mr-1">
                  Access Tier:
                </span>
                <button
                  onClick={() => setPathwayFilter("all")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pathwayFilter === "all"
                      ? "bg-stone-700 text-white"
                      : "bg-stone-800 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  All ({counts.all})
                </button>
                <button
                  onClick={() => setPathwayFilter("all-pathways")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pathwayFilter === "all-pathways"
                      ? "bg-amber-500/30 text-amber-300 border border-amber-500/50 shadow-xs"
                      : "bg-stone-800 text-stone-400 hover:text-amber-300"
                  }`}
                >
                  <Star size={11} className="fill-amber-400 text-amber-400" />
                  All-Access ({counts.allAccess})
                </button>
                <button
                  onClick={() => setPathwayFilter("us-residency")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pathwayFilter === "us-residency"
                      ? "bg-blue-500/30 text-blue-300 border border-blue-500/50 shadow-xs"
                      : "bg-stone-800 text-stone-400 hover:text-blue-300"
                  }`}
                >
                  🇺🇸 U.S. Residency ({counts.us})
                </button>
                <button
                  onClick={() => setPathwayFilter("uk-residency")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pathwayFilter === "uk-residency"
                      ? "bg-emerald-500/30 text-emerald-300 border border-emerald-500/50 shadow-xs"
                      : "bg-stone-800 text-stone-400 hover:text-emerald-300"
                  }`}
                >
                  🇬🇧 U.K. PLAB ({counts.uk})
                </button>
                <button
                  onClick={() => setPathwayFilter("australia-residency")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pathwayFilter === "australia-residency"
                      ? "bg-amber-500/30 text-amber-300 border border-amber-500/50 shadow-xs"
                      : "bg-stone-800 text-stone-400 hover:text-amber-300"
                  }`}
                >
                  🇦🇺 Australia AMC ({counts.aus})
                </button>
                <button
                  onClick={() => setPathwayFilter("canada-residency")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pathwayFilter === "canada-residency"
                      ? "bg-red-500/30 text-red-300 border border-red-500/50 shadow-xs"
                      : "bg-stone-800 text-stone-400 hover:text-red-300"
                  }`}
                >
                  🇨🇦 Canada CaRMS ({counts.can})
                </button>
              </div>
            </div>

            {/* DEVICE SECURITY & BINDING CONTROL BAR */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div
                  className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${
                    settings.enable_device_binding === "true"
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  }`}
                >
                  <Smartphone size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">Device Binding Mode:</span>
                    <span
                      className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                        settings.enable_device_binding === "true"
                          ? "bg-amber-950/80 text-amber-300 border border-amber-800/60"
                          : "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60"
                      }`}
                    >
                      {settings.enable_device_binding === "true"
                        ? "🔒 Strict (Single-Device)"
                        : "🔓 Off (Multi-Device / No Lockout)"}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    {settings.enable_device_binding === "true"
                      ? "Subscriptions are locked to 1 device. Users get blocked if they change devices."
                      : "Subscribers can log in across multiple devices without getting locked out after sessions."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  onClick={handleToggleDeviceBinding}
                  className={`text-xs font-bold h-8 px-3 rounded-xl transition-all ${
                    settings.enable_device_binding === "true"
                      ? "bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700"
                      : "bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-800/60"
                  }`}
                >
                  <RefreshCw size={12} className="mr-1.5" />
                  {settings.enable_device_binding === "true"
                    ? "Turn Binding OFF"
                    : "Turn Binding ON"}
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleUnbindAllDevices}
                  className="border-stone-800 bg-stone-950 hover:bg-stone-800 text-stone-300 text-xs font-medium h-8 px-3 rounded-xl"
                  title="Unbind all users so anyone currently locked out can log in immediately"
                >
                  <Unlock size={12} className="mr-1.5 text-emerald-400" />
                  Unbind All Devices
                </Button>
              </div>
            </div>

            {/* SUBSCRIPTION LIST */}
            {loading ? (
              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-12 text-center text-stone-400">
                <RefreshCw size={24} className="animate-spin mx-auto mb-3 text-emerald-400" />
                <p className="text-sm">Loading subscriptions from Supabase...</p>
              </div>
            ) : filteredSubscriptions.length === 0 ? (
              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-12 text-center text-stone-400">
                <Users size={32} className="mx-auto mb-3 text-stone-500" />
                <h3 className="text-base font-bold text-stone-200">
                  No requests match this filter
                </h3>
                <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
                  When students click &quot;Subscribe &amp; Download Guide&quot; on the pathway
                  page, their details and reference code will appear right here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSubscriptions.map((sub) => {
                  const isApproved = sub.status === "approved";
                  const isPending = sub.status === "pending";
                  const isRejected = sub.status === "rejected";

                  const directUserWhatsAppUrl = `https://wa.me/${sub.phone_whatsapp.replace(/[^0-9]/g, "")}`;
                  const approveWhatsAppUrl = buildAdminWhatsAppReplyLink(
                    sub.phone_whatsapp,
                    sub.full_name,
                    sub.reference_code,
                    sub.pathway_id,
                  );

                  return (
                    <div
                      key={sub.id}
                      className="bg-stone-900 border border-stone-800/90 hover:border-stone-700/80 rounded-2xl p-5 transition-all shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      {/* Left: Student Info */}
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-md bg-stone-800 text-emerald-400 border border-stone-700">
                            {sub.reference_code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                              isApproved
                                ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60"
                                : isPending
                                  ? "bg-amber-950/80 text-amber-300 border border-amber-800/60 animate-pulse"
                                  : "bg-rose-950/80 text-rose-300 border border-rose-800/60"
                            }`}
                          >
                            {isApproved && <CheckCircle2 size={11} />}
                            {isPending && <Clock size={11} />}
                            {isRejected && <XCircle size={11} />}
                            {sub.status.toUpperCase()}
                          </span>
                          <span className="text-xs text-stone-500">
                            {new Date(sub.created_at).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {sub.payment_provider === "paystack" && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-950/80 text-sky-300 border border-sky-800/60">
                              <CreditCard size={10} />
                              Paystack
                              {sub.payment_channel ? ` · ${sub.payment_channel.replace(/_/g, " ")}` : ""}
                              {sub.amount_paid ? ` · ${sub.amount_paid}` : ""}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-baseline gap-2">
                          <h4 className="text-base font-extrabold text-white">{sub.full_name}</h4>
                          <span className="text-xs text-stone-400">• {sub.email}</span>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-stone-400">
                          <a
                            href={directUserWhatsAppUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-semibold"
                          >
                            <MessageSquare size={13} />
                            {sub.phone_whatsapp}
                            <ExternalLink size={10} />
                          </a>
                          <span>|</span>
                          <span className="flex items-center gap-1.5">
                            {sub.pathway_id === "all-pathways" || sub.pathway_id === "all" ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-800/80 shadow-2xs">
                                <Star size={11} className="fill-amber-400 text-amber-400" />
                                All-Access Pass (All Pathways)
                              </span>
                            ) : sub.pathway_id === "uk-residency" ||
                              sub.pathway_id === "uk-plab" ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-800/60">
                                🇬🇧 U.K. PLAB Pathway
                              </span>
                            ) : sub.pathway_id === "australia-residency" ||
                              sub.pathway_id === "amc" ||
                              sub.pathway_id === "australia" ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-950/80 text-teal-300 border border-teal-800/60">
                                🇦🇺 Australian Medical Pathway
                              </span>
                            ) : sub.pathway_id === "canada-residency" ||
                              sub.pathway_id === "carms" ||
                              sub.pathway_id === "canada" ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-950/80 text-red-300 border border-red-800/60">
                                🇨🇦 Canadian Medical Pathway (CaRMS)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-950/80 text-blue-300 border border-blue-800/60">
                                🇺🇸 U.S. Residency (USMLE)
                              </span>
                            )}
                          </span>
                        </div>

                        {/* Device Security & Anti-Sharing Status */}
                        <div className="pt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                          {sub.bound_device_id ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-stone-800 border border-stone-700 text-stone-300 font-medium">
                              <Smartphone size={12} className="text-emerald-400" />
                              <span>
                                Locked to:{" "}
                                <strong className="text-white">
                                  {sub.last_device_name || "1 Registered Device"}
                                </strong>
                              </span>
                              {sub.last_accessed_at && (
                                <span className="text-stone-500 font-mono text-[10px]">
                                  (Active: {new Date(sub.last_accessed_at).toLocaleDateString()})
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-stone-800/60 border border-stone-800 text-stone-400">
                              <Unlock size={12} className="text-stone-500" />
                              <span>Device Unbound (locks to first login device)</span>
                            </span>
                          )}
                          {Boolean(sub.device_reset_count && sub.device_reset_count > 0) && (
                            <span className="text-[10px] text-stone-500 font-mono">
                              ({sub.device_reset_count} device reset
                              {sub.device_reset_count === 1 ? "" : "s"})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-stone-800/80">
                        {isPending && (
                          <Button
                            disabled={actionLoadingId === sub.id}
                            onClick={() => handleApprove(sub)}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-9 px-4 rounded-xl shadow-xs disabled:opacity-50"
                          >
                            {actionLoadingId === sub.id ? (
                              <RefreshCw size={14} className="mr-1.5 animate-spin" />
                            ) : (
                              <CheckCircle2 size={14} className="mr-1.5" />
                            )}
                            Approve Access
                          </Button>
                        )}

                        {isApproved && (
                          <a
                            href={approveWhatsAppUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800/60 font-bold text-xs h-9 px-3.5 rounded-xl transition-colors"
                          >
                            <Send size={13} />
                            WhatsApp Confirmation
                          </a>
                        )}

                        {sub.bound_device_id ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={actionLoadingId === sub.id}
                            onClick={() => handleResetDevice(sub)}
                            className="border-amber-900/60 bg-amber-950/30 text-amber-300 hover:text-white hover:bg-amber-900/50 text-xs h-9 rounded-xl font-medium disabled:opacity-50"
                            title="Unbind this device so the subscriber can connect on a new phone or computer"
                          >
                            {actionLoadingId === sub.id ? (
                              <RefreshCw size={13} className="mr-1 animate-spin text-amber-400" />
                            ) : (
                              <Unlock size={13} className="mr-1 text-amber-400" />
                            )}
                            Unbind Device
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 font-medium px-2 py-1 rounded-lg bg-stone-900/60 border border-stone-800">
                            <Unlock size={11} className="text-stone-600" />
                            Unbound
                          </span>
                        )}

                        {isPending && (
                          <Button
                            variant="outline"
                            disabled={actionLoadingId === sub.id}
                            onClick={() => handleReject(sub)}
                            className="border-stone-800 text-stone-400 hover:text-rose-400 hover:bg-rose-950/20 text-xs h-9 rounded-xl disabled:opacity-50"
                          >
                            Reject
                          </Button>
                        )}

                        {isApproved && (
                          <Button
                            variant="outline"
                            disabled={actionLoadingId === sub.id}
                            onClick={() => handleRevoke(sub)}
                            className="border-stone-800 text-stone-400 hover:text-amber-400 text-xs h-9 rounded-xl disabled:opacity-50"
                            title="Revert status back to pending and lock access"
                          >
                            {actionLoadingId === sub.id ? (
                              <RefreshCw size={13} className="mr-1 animate-spin text-amber-400" />
                            ) : null}
                            Revoke
                          </Button>
                        )}

                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={actionLoadingId === sub.id}
                          onClick={() => handleDelete(sub)}
                          className="text-stone-500 hover:text-rose-400 hover:bg-stone-800 h-9 w-9 rounded-xl disabled:opacity-50"
                          title="Delete record"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RESOURCE LIBRARY & UPLOADS */}
        {activeTab === "resources" && (
          <div className="space-y-6">
            {/* TOP HEADER & STATS */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-6 sm:p-7 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="size-2 rounded-full bg-emerald-400" />
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                      BMS Downloadable Materials
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    Resource Library & File Manager
                  </h3>
                  <p className="text-xs text-stone-400 mt-1 max-w-2xl leading-relaxed">
                    Upload multiple study guides, USMLE schedules, checklists, CV templates, and
                    workbooks. Files are securely stored in Supabase Storage and can be gated for
                    subscribers or made free for all visitors.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-center">
                    <div className="text-xl font-black text-white">{uploadedResources.length}</div>
                    <div className="text-[11px] text-stone-400 font-medium">Total Files</div>
                  </div>
                  <div className="bg-stone-950 border border-emerald-900/60 rounded-xl px-4 py-2.5 text-center">
                    <div className="text-xl font-black text-emerald-300">
                      {uploadedResources.filter((r) => r.is_gated).length}
                    </div>
                    <div className="text-[11px] text-emerald-400 font-medium">Subscribers Only</div>
                  </div>
                  <div className="bg-stone-950 border border-blue-900/60 rounded-xl px-4 py-2.5 text-center">
                    <div className="text-xl font-black text-blue-300">
                      {uploadedResources.filter((r) => !r.is_gated).length}
                    </div>
                    <div className="text-[11px] text-blue-400 font-medium">Free Downloads</div>
                  </div>
                </div>
              </div>
            </div>

            {/* UPLOAD FORM CARD */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-6 sm:p-7 shadow-sm">
              <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-stone-800">
                <div className="size-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <Upload size={16} />
                </div>
                <div>
                  <h4 className="text-base font-extrabold text-white">
                    Upload New Guide or Material
                  </h4>
                  <p className="text-xs text-stone-400">
                    Add a new PDF, checklist, or template to the platform
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateResource} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* File Selection */}
                  <div className="md:col-span-2">
                    <Label className="text-xs font-bold text-stone-300 mb-1.5 block">
                      Choose File (.pdf, .docx, .xlsx, .zip) *
                    </Label>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <div className="relative flex-1">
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
                          className="w-full text-xs text-stone-400 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 file:cursor-pointer bg-stone-950 border border-stone-800 rounded-xl p-1.5"
                        />
                      </div>
                      {selectedResourceFile && (
                        <span className="text-xs text-emerald-400 font-mono font-medium truncate max-w-xs self-center">
                          {selectedResourceFile.name} (
                          {Math.round(selectedResourceFile.size / 1024)} KB)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Resource Title */}
                  <div className="md:col-span-2">
                    <Label className="text-xs font-bold text-stone-300 mb-1.5 block">
                      Resource Title *
                    </Label>
                    <Input
                      type="text"
                      placeholder="e.g. USMLE Step 1 12-Week High-Yield Study Schedule"
                      value={newResourceForm.title}
                      onChange={(e) =>
                        setNewResourceForm({ ...newResourceForm, title: e.target.value })
                      }
                      className="bg-stone-950 border-stone-700 text-white text-sm focus:border-emerald-500"
                    />
                  </div>

                  {/* Category */}
                  <div>
                    <Label className="text-xs font-bold text-stone-300 mb-1.5 block">
                      Category *
                    </Label>
                    <select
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
                      className="w-full h-10 px-3 rounded-xl bg-stone-950 border border-stone-700 text-white text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                    >
                      <option value="U.K. PLAB">🇬🇧 U.K. PLAB</option>
                      <option value="U.S. Residency">🇺🇸 U.S. Residency</option>
                      <option value="Australia AMC">🇦🇺 Australia AMC</option>
                      <option value="Exam Preparation">Exam Preparation</option>
                      <option value="CV & Interview">CV & Interview</option>
                      <option value="Research & Publications">Research & Publications</option>
                      <option value="Postgraduate Training">Postgraduate Training</option>
                      <option value="Scholarships & Funding">Scholarships & Funding</option>
                      <option value="General Resources">General Resources</option>
                    </select>
                  </div>

                  {/* Target Pathway */}
                  <div>
                    <Label className="text-xs font-bold text-stone-300 mb-1.5 block">
                      Target Pathway *
                    </Label>
                    <select
                      value={newResourceForm.pathway_id}
                      onChange={(e) =>
                        setNewResourceForm({ ...newResourceForm, pathway_id: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-stone-950 border border-stone-700 text-white text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                    >
                      <option value="uk-residency">🇬🇧 U.K. PLAB Pathway</option>
                      <option value="us-residency">🇺🇸 U.S. Residency Pathway</option>
                      <option value="australia-residency">🇦🇺 Australian Medical Pathway</option>
                      <option value="canada-residency">🇨🇦 Canadian Medical Pathway (CaRMS)</option>
                      <option value="all-pathways">🌐 All Pathways (All-Access)</option>
                    </select>
                  </div>

                  {/* Resource Type */}
                  <div className="md:col-span-2">
                    <Label className="text-xs font-bold text-stone-300 mb-1.5 block">
                      Resource Type
                    </Label>
                    <select
                      value={newResourceForm.resource_type}
                      onChange={(e) =>
                        setNewResourceForm({ ...newResourceForm, resource_type: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-stone-950 border border-stone-700 text-white text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                    >
                      <option value="Complete Guide">Complete Guide</option>
                      <option value="Checklist">Checklist</option>
                      <option value="Template">Template</option>
                      <option value="Workbook">Workbook</option>
                      <option value="Roadmap">Roadmap</option>
                      <option value="Cheatsheet">Cheatsheet</option>
                    </select>
                  </div>

                  {/* Short Description */}
                  <div className="md:col-span-2">
                    <Label className="text-xs font-bold text-stone-300 mb-1.5 block">
                      Description / Student Instructions (Optional)
                    </Label>
                    <textarea
                      rows={2}
                      placeholder="Brief note explaining how students should use this guide or checklist..."
                      value={newResourceForm.description}
                      onChange={(e) =>
                        setNewResourceForm({ ...newResourceForm, description: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-700 text-white text-xs leading-relaxed focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  {/* Direct Link (Alternative) */}
                  <div className="md:col-span-2">
                    <Label className="text-xs font-bold text-stone-300 mb-1 block">
                      Or Direct File URL (Optional fallback)
                    </Label>
                    <p className="text-[11px] text-stone-500 mb-1.5">
                      If the file is already uploaded to Google Drive, AWS S3, or Supabase, paste
                      the link here.
                    </p>
                    <Input
                      type="url"
                      placeholder="https://..."
                      value={newResourceForm.direct_url}
                      onChange={(e) =>
                        setNewResourceForm({ ...newResourceForm, direct_url: e.target.value })
                      }
                      className="bg-stone-950 border-stone-700 text-white text-xs font-mono"
                    />
                  </div>

                  {/* Access & Gating Options */}
                  <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-stone-950/80 border border-stone-800">
                    <div className="flex items-center gap-6">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="access_level"
                          checked={newResourceForm.is_gated}
                          onChange={() =>
                            setNewResourceForm({ ...newResourceForm, is_gated: true })
                          }
                          className="accent-emerald-500"
                        />
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <Lock size={12} />
                          Subscribers Only
                        </span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="access_level"
                          checked={!newResourceForm.is_gated}
                          onChange={() =>
                            setNewResourceForm({ ...newResourceForm, is_gated: false })
                          }
                          className="accent-blue-500"
                        />
                        <span className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
                          <Globe size={12} />
                          Free Public Download
                        </span>
                      </label>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newResourceForm.is_primary_guide}
                        onChange={(e) =>
                          setNewResourceForm({
                            ...newResourceForm,
                            is_primary_guide: e.target.checked,
                          })
                        }
                        className="rounded accent-emerald-500"
                      />
                      <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                        <Star size={12} />
                        {newResourceForm.pathway_id === "uk-residency" ||
                        newResourceForm.category === "U.K. PLAB"
                          ? "Set as Primary Guide for 🇬🇧 U.K. PLAB Pathway"
                          : newResourceForm.pathway_id === "australia-residency" ||
                            newResourceForm.category === "Australia AMC"
                          ? "Set as Primary Guide for 🇦🇺 Australian Medical Pathway"
                          : "Set as Primary Guide for 🇺🇸 U.S. Residency Pathway"}
                      </span>
                    </label>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    type="submit"
                    disabled={uploadingResource}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold h-10 px-6 rounded-xl shadow-xs"
                  >
                    <Plus size={14} className="mr-1.5" />
                    {uploadingResource ? "Uploading & Saving File..." : "Upload & Add to Resources"}
                  </Button>
                </div>
              </form>
            </div>

            {/* SEARCH AND FILTER BAR */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
                />
                <Input
                  type="text"
                  placeholder="Search resources by title, category, or file..."
                  value={resourceSearch}
                  onChange={(e) => setResourceSearch(e.target.value)}
                  className="bg-stone-950 border-stone-800 pl-10 text-white text-xs h-10 rounded-xl"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {[
                  { id: "all", label: "All Files" },
                  { id: "uk-residency", label: "🇬🇧 U.K. PLAB" },
                  { id: "U.S. Residency", label: "🇺🇸 U.S. Residency" },
                  { id: "Exam", label: "Exam Prep" },
                  { id: "CV", label: "CV & Toolkit" },
                  { id: "gated", label: "Subscribers Only" },
                  { id: "free", label: "Free Downloads" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setResourceFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      resourceFilter === f.id
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "text-stone-400 hover:text-stone-200 hover:bg-stone-800"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* RESOURCE LIST */}
            {filteredResources.length === 0 ? (
              <div className="bg-stone-900 border border-stone-800 rounded-2xl p-12 text-center">
                <FolderOpen className="size-12 mx-auto text-stone-600 mb-3" />
                <h4 className="text-base font-bold text-white">No resources matching filter</h4>
                <p className="text-xs text-stone-400 mt-1 max-w-md mx-auto">
                  {uploadedResources.length === 0
                    ? "Upload your first study schedule, checklist, or guide above to make it available for download."
                    : "Try adjusting your search query or filter category."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredResources.map((res) => (
                  <div
                    key={res.id}
                    className="bg-stone-900 border border-stone-800 hover:border-stone-700 rounded-2xl p-5 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="size-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                        <FileText size={20} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-gold px-2 py-0.5 rounded bg-stone-950 border border-stone-800">
                            {res.category}
                          </span>
                          {/* Pathway badge */}
                          {res.pathway_id === "uk-residency" || res.category === "U.K. PLAB" ? (
                            <span className="text-[11px] font-bold text-sky-300 bg-sky-950/70 border border-sky-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              🇬🇧 U.K. PLAB
                            </span>
                          ) : res.pathway_id === "australia-residency" || res.category === "Australia AMC" ? (
                            <span className="text-[11px] font-bold text-teal-300 bg-teal-950/70 border border-teal-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              🇦🇺 Australia AMC
                            </span>
                          ) : res.pathway_id === "us-residency" || res.category === "U.S. Residency" ? (
                            <span className="text-[11px] font-bold text-rose-300 bg-rose-950/70 border border-rose-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              🇺🇸 U.S. Residency
                            </span>
                          ) : res.pathway_id === "all-pathways" ? (
                            <span className="text-[11px] font-bold text-indigo-300 bg-indigo-950/70 border border-indigo-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              🌐 All Pathways
                            </span>
                          ) : null}
                          <span className="text-[11px] font-bold text-stone-300 px-2 py-0.5 rounded bg-stone-800">
                            {res.resource_type}
                          </span>
                          {res.is_gated ? (
                            <span className="text-[11px] font-bold text-emerald-400 bg-emerald-950/80 border border-emerald-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              <Lock size={10} /> Subscribers Only
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-blue-400 bg-blue-950/80 border border-blue-800/60 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              <Globe size={10} /> Free Download
                            </span>
                          )}
                          {res.is_primary_guide && (
                            <span className="text-[11px] font-bold text-amber-300 bg-amber-950/80 border border-amber-800/60 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 shadow-xs">
                              <Star size={10} className="fill-amber-300" />
                              {res.pathway_id === "uk-residency" || res.category === "U.K. PLAB"
                                ? "Primary U.K. Guide"
                                : res.pathway_id === "australia-residency" || res.category === "Australia AMC"
                                ? "Primary Australia Guide"
                                : "Primary U.S. Guide"}
                            </span>
                          )}
                        </div>

                        <h4 className="text-base font-extrabold text-white truncate">
                          {res.title}
                        </h4>

                        {res.description && (
                          <p className="text-xs text-stone-400 mt-1 line-clamp-2 leading-relaxed">
                            {res.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-stone-500 font-mono">
                          <span className="truncate max-w-xs text-stone-400">{res.filename}</span>
                          {res.file_size && <span>· {res.file_size}</span>}
                          <span>· {new Date(res.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-stone-800">
                      {!res.is_primary_guide && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSetPrimaryResource(res)}
                          className="border-amber-900/60 text-amber-300 hover:bg-amber-950/30 text-xs h-9 rounded-xl font-bold cursor-pointer"
                          title={`Set as the default file downloaded when students click DOWNLOAD COMPLETE GUIDE on the ${
                            res.pathway_id === "uk-residency" || res.category === "U.K. PLAB"
                              ? "U.K. PLAB"
                              : res.pathway_id === "australia-residency" || res.category === "Australia AMC"
                              ? "Australian Medical"
                              : "U.S. Residency"
                          } roadmap`}
                        >
                          <Star size={12} className="mr-1.5" />
                          Set Primary (
                          {res.pathway_id === "uk-residency" || res.category === "U.K. PLAB"
                            ? "🇬🇧 U.K."
                            : res.pathway_id === "australia-residency" || res.category === "Australia AMC"
                            ? "🇦🇺 Aus"
                            : "🇺🇸 U.S."}
                          )
                        </Button>
                      )}

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          toast.loading(`Downloading "${res.title}"...`, {
                            id: `admin-dl-${res.id}`,
                          });
                          const ok = await triggerFileDownload(res.file_url, res.filename);
                          if (ok) {
                            toast.success(`"${res.title}" downloaded!`, {
                              id: `admin-dl-${res.id}`,
                            });
                          } else {
                            toast.error("Download failed", { id: `admin-dl-${res.id}` });
                          }
                        }}
                        className="bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-colors h-9 rounded-xl border-stone-700 cursor-pointer"
                      >
                        <Download size={13} className="mr-1.5" />
                        Download PDF
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          navigator.clipboard.writeText(res.file_url);
                          toast.success("Direct download link copied to clipboard!");
                        }}
                        className="text-stone-400 hover:text-white hover:bg-stone-800 h-9 w-9 rounded-xl"
                        title="Copy direct file download link"
                      >
                        <Copy size={13} />
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteResource(res)}
                        className="text-stone-500 hover:text-rose-400 hover:bg-rose-950/30 h-9 w-9 rounded-xl"
                        title="Delete resource"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: WHATSAPP & SETTINGS */}
        {activeTab === "settings" && (
          <div className="max-w-3xl bg-stone-900 border border-stone-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="mb-6 pb-4 border-b border-stone-800">
              <h3 className="text-xl font-black text-white tracking-tight">
                Paystack Payments, Pricing &amp; Support Configuration
              </h3>
              <p className="text-xs text-stone-400 mt-1">
                Paystack charges users the authoritative GHS amounts below via Edge Functions.
                Your <code className="text-emerald-400">PAYSTACK_SECRET_KEY</code> is stored in
                Supabase Edge Function secrets, never here.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-6">
              {/* Setting 1: WhatsApp Number */}
              <div>
                <Label className="text-xs font-bold text-stone-200">
                  Admin WhatsApp Phone Number (with Country Code) *
                </Label>
                <p className="text-xs text-stone-500 mb-2">
                  Include your international country code (e.g.{" "}
                  <code className="text-emerald-400">+233240000000</code> for Ghana or{" "}
                  <code className="text-emerald-400">+1...</code> for US). Users will be redirected
                  to chat with this number.
                </p>
                <div className="flex gap-2">
                  <Input
                    value={settingsForm.whatsapp_number}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, whatsapp_number: e.target.value })
                    }
                    placeholder="+233240000000"
                    required
                    className="bg-stone-950 border-stone-700 text-white font-mono text-sm max-w-md focus:border-emerald-500"
                  />
                  <a
                    href={`https://wa.me/${settingsForm.whatsapp_number.replace(/[^0-9]/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-400 border border-stone-700 text-xs font-bold transition-colors"
                  >
                    Test Number <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              {/* Setting 2: Authoritative Paystack GHS Charge Amounts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-stone-950/60 border border-stone-800">
                <div>
                  <Label className="text-xs font-bold text-stone-200">
                    Single Pathway Charge (GHS) *
                  </Label>
                  <p className="text-[11px] text-stone-500 mb-2">
                    Exact amount Paystack charges server-side (e.g. <code className="text-emerald-400">350</code>).
                  </p>
                  <Input
                    type="number"
                    min="1"
                    step="0.01"
                    value={settingsForm.single_price_ghs || "350"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        single_price_ghs: e.target.value,
                        subscription_price: `GHS ${e.target.value}`,
                      })
                    }
                    placeholder="350"
                    className="bg-stone-950 border-stone-700 text-white font-mono text-sm focus:border-emerald-500"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold text-stone-200">
                    All-Access Pass Charge (GHS) *
                  </Label>
                  <p className="text-[11px] text-stone-500 mb-2">
                    Exact amount Paystack charges server-side (e.g. <code className="text-emerald-400">550</code>).
                  </p>
                  <Input
                    type="number"
                    min="1"
                    step="0.01"
                    value={settingsForm.all_access_price_ghs || "550"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        all_access_price_ghs: e.target.value,
                        all_access_price: `GHS ${e.target.value}`,
                      })
                    }
                    placeholder="550"
                    className="bg-stone-950 border-stone-700 text-white font-mono text-sm focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Setting 2a: Single Pathway Subscription Price Display */}
              <div>
                <Label className="text-xs font-bold text-stone-200">
                  Single Pathway Display Label
                </Label>
                <p className="text-xs text-stone-500 mb-2">
                  Label shown on the plan card (e.g. &quot;GHS 350&quot;).
                </p>
                <Input
                  value={settingsForm.subscription_price}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, subscription_price: e.target.value })
                  }
                  placeholder="GHS 350"
                  className="bg-stone-950 border-stone-700 text-white text-sm max-w-md focus:border-emerald-500"
                />
              </div>

              {/* Setting 2b: All-Access Pass Price Display */}
              <div>
                <Label className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                  <Star size={13} className="fill-amber-400 text-amber-400" />
                  All-Access Pass Display Label
                </Label>
                <p className="text-xs text-stone-500 mb-2">
                  Label shown on the All-Access card (e.g. &quot;GHS 550&quot;).
                </p>
                <Input
                  value={settingsForm.all_access_price || ""}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, all_access_price: e.target.value })
                  }
                  placeholder="GHS 550"
                  className="bg-stone-950 border-stone-700 text-white text-sm max-w-md focus:border-emerald-500"
                />
              </div>

              {/* Setting 3: Default Message Template */}
              <div>
                <Label className="text-xs font-bold text-stone-200">
                  Default Pre-filled WhatsApp Message Template
                </Label>
                <p className="text-xs text-stone-500 mb-2">
                  Available placeholder tags:{" "}
                  <code className="text-emerald-400 font-bold">&#123;code&#125;</code> (Reference
                  Code), <code className="text-emerald-400 font-bold">&#123;email&#125;</code>{" "}
                  (Student Email),{" "}
                  <code className="text-emerald-400 font-bold">&#123;name&#125;</code> (Student
                  Name).
                </p>
                <textarea
                  rows={3}
                  value={settingsForm.whatsapp_default_message}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, whatsapp_default_message: e.target.value })
                  }
                  className="w-full bg-stone-950 border border-stone-700 text-white rounded-xl p-3 text-xs sm:text-sm focus:border-emerald-500 focus:outline-hidden"
                />
                <div className="mt-2 p-3 bg-stone-950/70 border border-stone-800 rounded-xl">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Live Preview:
                  </span>
                  <p className="text-xs text-stone-300 mt-1 italic">
                    &ldquo;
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
                    &rdquo;
                  </p>
                </div>
              </div>

              {/* Setting: Complete Guide PDF Uploads */}
              <div className="pt-4 border-t border-stone-800 space-y-6">
                <div>
                  <h4 className="text-sm font-black text-white flex items-center gap-2">
                    <FileText className="size-4 text-emerald-400" />
                    Official Pathway Roadmap PDF Guides
                  </h4>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Upload or configure the official PDF downloads for the &ldquo;DOWNLOAD COMPLETE GUIDE&rdquo; hero button on each pathway.
                  </p>
                </div>

                {/* Storage RLS Error Banner */}
                {storageError && (
                  <div className="bg-rose-950/70 border border-rose-500/50 rounded-xl p-4 text-xs text-rose-200 shadow-md">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="size-5 text-rose-400 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="font-bold text-white text-sm">
                          Supabase Storage Bucket & RLS Setup Required
                        </p>
                        <p className="text-rose-200/90 mt-1 leading-relaxed">
                          The error <code>{storageError}</code> occurs because the Supabase storage
                          bucket <code>pathway-guides</code> has not been created or lacks a
                          Row-Level Security (RLS) policy allowing uploads.
                        </p>
                        <p className="text-rose-100 font-semibold mt-2">Fix in 10 seconds:</p>
                        <ol className="list-decimal list-inside text-rose-200/90 space-y-1 mt-1">
                          <li>Click &ldquo;Copy Storage Fix SQL&rdquo; below.</li>
                          <li>Open your Supabase SQL Editor and paste it.</li>
                          <li>Click &ldquo;Run&rdquo;, then retry uploading your PDF!</li>
                        </ol>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              navigator.clipboard.writeText(BMS_STORAGE_FIX_SQL);
                              toast.success(
                                "Storage SQL script copied! Now paste & run in Supabase SQL Editor.",
                              );
                            }}
                            className="bg-rose-600 hover:bg-rose-500 text-white font-bold h-8 text-xs rounded-lg"
                          >
                            <Copy size={13} className="mr-1.5" />
                            Copy Storage Fix SQL
                          </Button>
                          <a
                            href="https://supabase.com/dashboard/project/owurtseimitnofbdepoq/sql/new"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-200 border border-stone-700 text-xs font-semibold transition-colors"
                          >
                            Open Supabase SQL Editor <ExternalLink size={11} />
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 1. U.K. PLAB Guide PDF */}
                <div className="p-4 rounded-xl bg-stone-950/60 border border-stone-800/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-white flex items-center gap-1.5">
                      🇬🇧 U.K. Pathway Complete Guide PDF
                    </Label>
                    {settings.uk_guide_pdf_url && (
                      <span className="text-[10px] font-bold text-sky-400 bg-sky-950/80 border border-sky-800/60 px-2 py-0.5 rounded-full">
                        ✓ U.K. Guide Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Target page: <code>/career-exploration/uk-residency</code>
                  </p>

                  {settings.uk_guide_pdf_url ? (
                    <div className="bg-stone-900 border border-stone-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="size-8 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {settings.uk_guide_pdf_filename || "BMS-UK-Postgraduate-Pathway-Guide.pdf"}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              toast.loading("Downloading U.K. Guide...", {
                                id: "admin-uk-dl",
                              });
                              const ok = await triggerFileDownload(
                                settings.uk_guide_pdf_url || "",
                                settings.uk_guide_pdf_filename ||
                                  "BMS-UK-Postgraduate-Pathway-Guide.pdf",
                              );
                              if (ok) {
                                toast.success("U.K. Guide downloaded!", { id: "admin-uk-dl" });
                              } else {
                                toast.error("Download failed", { id: "admin-uk-dl" });
                              }
                            }}
                            className="text-[11px] text-sky-400 hover:text-sky-300 underline font-semibold flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                          >
                            Download PDF <Download size={10} />
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <input
                          type="file"
                          id="uk-guide-pdf-replace"
                          accept=".pdf"
                          onChange={handleUkPdfUpload}
                          disabled={uploadingUkPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="uk-guide-pdf-replace"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingUkPdf ? "Uploading..." : "Replace U.K. PDF"}
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-dashed border-stone-800 rounded-xl p-4 text-center bg-stone-950/40">
                      <p className="text-xs text-stone-400">No U.K. guide PDF uploaded yet</p>
                      <div className="mt-2.5">
                        <input
                          type="file"
                          id="uk-guide-pdf-upload"
                          accept=".pdf"
                          onChange={handleUkPdfUpload}
                          disabled={uploadingUkPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="uk-guide-pdf-upload"
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingUkPdf ? "Uploading..." : "Upload U.K. PLAB PDF Guide"}
                        </label>
                      </div>
                    </div>
                  )}

                    <div>
                      <Label className="text-[11px] font-semibold text-stone-400 block mb-1">
                        Direct U.K. PDF Download URL (Optional)
                      </Label>
                      <Input
                        type="url"
                        placeholder="https://..."
                        value={settingsForm.uk_guide_pdf_url || ""}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, uk_guide_pdf_url: e.target.value })
                        }
                        className="bg-stone-950 border-stone-800 text-white text-xs font-mono"
                      />
                      <p className="text-[10px] text-stone-500 mt-1">
                        💡 Tip: In Supabase Storage, click the <strong>...</strong> next to the file
                        and choose <strong>Copy URL</strong>. Do not copy the browser address bar.
                        Or simply click <strong>Upload / Replace U.K. PDF</strong> above!
                      </p>
                    </div>
                </div>

                {/* 2. U.S. Residency Guide PDF */}
                <div className="p-4 rounded-xl bg-stone-950/60 border border-stone-800/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-white flex items-center gap-1.5">
                      🇺🇸 U.S. Residency Complete Guide PDF
                    </Label>
                    {settings.guide_pdf_url && (
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/80 border border-emerald-800/60 px-2 py-0.5 rounded-full">
                        ✓ U.S. Guide Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Target page: <code>/career-exploration</code>
                  </p>

                  {settings.guide_pdf_url ? (
                    <div className="bg-stone-900 border border-stone-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="size-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {settings.guide_pdf_filename || "BMS-US-Residency-Pathway-Guide.pdf"}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              toast.loading("Downloading U.S. Residency Guide...", {
                                id: "admin-us-dl",
                              });
                              const ok = await triggerFileDownload(
                                settings.guide_pdf_url || "",
                                settings.guide_pdf_filename ||
                                  "BMS_USMLE_Residency_Pathway_PRESENTABLE (1).pdf",
                              );
                              if (ok) {
                                toast.success("U.S. Guide downloaded!", { id: "admin-us-dl" });
                              } else {
                                toast.error("Download failed", { id: "admin-us-dl" });
                              }
                            }}
                            className="text-[11px] text-emerald-400 hover:text-emerald-300 underline font-semibold flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                          >
                            Download PDF <Download size={10} />
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <input
                          type="file"
                          id="guide-pdf-replace"
                          accept=".pdf"
                          onChange={handlePdfUpload}
                          disabled={uploadingPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="guide-pdf-replace"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingPdf ? "Uploading..." : "Replace U.S. PDF"}
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-dashed border-stone-800 rounded-xl p-4 text-center bg-stone-950/40">
                      <p className="text-xs text-stone-400">No U.S. guide PDF uploaded yet</p>
                      <div className="mt-2.5">
                        <input
                          type="file"
                          id="guide-pdf-upload"
                          accept=".pdf"
                          onChange={handlePdfUpload}
                          disabled={uploadingPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="guide-pdf-upload"
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingPdf ? "Uploading..." : "Upload U.S. Residency PDF Guide"}
                        </label>
                      </div>
                    </div>
                  )}

                    <div>
                      <Label className="text-[11px] font-semibold text-stone-400 block mb-1">
                        Direct U.S. PDF Download URL (Optional)
                      </Label>
                      <Input
                        type="url"
                        placeholder="https://..."
                        value={settingsForm.guide_pdf_url || ""}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, guide_pdf_url: e.target.value })
                        }
                        className="bg-stone-950 border-stone-800 text-white text-xs font-mono"
                      />
                      <p className="text-[10px] text-stone-500 mt-1">
                        💡 Tip: In Supabase Storage, click the <strong>...</strong> next to the file
                        and choose <strong>Copy URL</strong>. Do not copy the browser address bar.
                        Or simply click <strong>Upload / Replace U.S. PDF</strong> above!
                      </p>
                    </div>
                </div>

                {/* 3. 🇦🇺 Australian Medical Pathway Guide PDF */}
                <div className="p-4 rounded-xl bg-stone-950/60 border border-stone-800/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-white flex items-center gap-1.5">
                      🇦🇺 Australian Medical Pathway Complete Guide PDF
                    </Label>
                    {settings.australia_guide_pdf_url && (
                      <span className="text-[10px] font-bold text-amber-400 bg-amber-950/80 border border-amber-800/60 px-2 py-0.5 rounded-full">
                        ✓ Australia Guide Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Target page: <code>/career-exploration/australia-residency</code>
                  </p>

                  {settings.australia_guide_pdf_url ? (
                    <div className="bg-stone-900 border border-stone-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="size-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {settings.australia_guide_pdf_filename || "BMS-Australia-AMC-Pathway-Guide.pdf"}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              toast.loading("Downloading Australian Medical Guide...", {
                                id: "admin-aus-dl",
                              });
                              const ok = await triggerFileDownload(
                                settings.australia_guide_pdf_url || "",
                                settings.australia_guide_pdf_filename ||
                                  "BMS_AMC_Standard_Pathway_COMPLETE_GUIDE.pdf",
                              );
                              if (ok) {
                                toast.success("Australia Guide downloaded!", { id: "admin-aus-dl" });
                              } else {
                                toast.error("Download failed", { id: "admin-aus-dl" });
                              }
                            }}
                            className="text-[11px] text-amber-400 hover:text-amber-300 underline font-semibold flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                          >
                            Download PDF <Download size={10} />
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <input
                          type="file"
                          id="aus-guide-pdf-replace"
                          accept=".pdf"
                          onChange={handleAusPdfUpload}
                          disabled={uploadingAusPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="aus-guide-pdf-replace"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingAusPdf ? "Uploading..." : "Replace Australia PDF"}
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-dashed border-stone-800 rounded-xl p-4 text-center bg-stone-950/40">
                      <p className="text-xs text-stone-400">No Australia guide PDF uploaded yet</p>
                      <div className="mt-2.5">
                        <input
                          type="file"
                          id="aus-guide-pdf-upload"
                          accept=".pdf"
                          onChange={handleAusPdfUpload}
                          disabled={uploadingAusPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="aus-guide-pdf-upload"
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingAusPdf ? "Uploading..." : "Upload Australia AMC PDF Guide"}
                        </label>
                      </div>
                    </div>
                  )}

                  <div>
                    <Label className="text-[11px] font-semibold text-stone-400 block mb-1">
                      Direct Australia PDF Download URL (Optional)
                    </Label>
                    <Input
                      type="url"
                      placeholder="https://..."
                      value={settingsForm.australia_guide_pdf_url || ""}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, australia_guide_pdf_url: e.target.value })
                      }
                      className="bg-stone-950 border-stone-800 text-white text-xs font-mono"
                    />
                    <p className="text-[10px] text-stone-500 mt-1">
                      💡 Tip: In Supabase Storage, click the <strong>...</strong> next to the file
                      and choose <strong>Copy URL</strong>. Do not copy the browser address bar.
                      Or simply click <strong>Upload / Replace Australia PDF</strong> above!
                    </p>
                  </div>
                </div>

                {/* Guide: Canadian Medical Pathway (CaRMS) */}
                <div className="bg-stone-950 border border-stone-800/80 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <Label className="text-xs font-bold text-stone-200 flex items-center gap-2">
                      <span className="text-base">🇨🇦</span>
                      Canadian Medical Pathway Complete Guide PDF
                    </Label>
                    <span className="text-[10px] text-red-400 font-mono">
                      pathway_id: canada-residency
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Target page: <code>/career-exploration/canada-residency</code>
                  </p>

                  {settings.canada_guide_pdf_url ? (
                    <div className="bg-stone-900 border border-stone-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="size-8 rounded-lg bg-red-500/20 text-red-400 flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {settings.canada_guide_pdf_filename || "BMS-Canada-Residency-Pathway-Guide.pdf"}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              toast.loading("Downloading Canadian Medical Guide...", {
                                id: "admin-can-dl",
                              });
                              const ok = await triggerFileDownload(
                                settings.canada_guide_pdf_url || "",
                                settings.canada_guide_pdf_filename ||
                                  "BMS-Canada-Residency-Pathway-Guide.pdf",
                                "canada-residency",
                              );
                              if (ok) {
                                toast.success("Canada Guide downloaded!", { id: "admin-can-dl" });
                              } else {
                                toast.error("Download failed", { id: "admin-can-dl" });
                              }
                            }}
                            className="text-[11px] text-red-400 hover:text-red-300 underline font-medium flex items-center gap-1 mt-0.5 cursor-pointer"
                          >
                            <Download size={11} /> Test Verified Download
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <input
                          type="file"
                          id="can-guide-pdf-replace"
                          accept=".pdf"
                          onChange={handleCanPdfUpload}
                          disabled={uploadingCanPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="can-guide-pdf-replace"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingCanPdf ? "Uploading..." : "Replace Canada PDF"}
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-dashed border-stone-800 rounded-xl p-4 text-center bg-stone-950/40">
                      <p className="text-xs text-stone-400">No Canada guide PDF uploaded yet</p>
                      <div className="mt-2.5">
                        <input
                          type="file"
                          id="can-guide-pdf-upload"
                          accept=".pdf"
                          onChange={handleCanPdfUpload}
                          disabled={uploadingCanPdf}
                          className="sr-only"
                        />
                        <label
                          htmlFor="can-guide-pdf-upload"
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Upload size={12} />
                          {uploadingCanPdf ? "Uploading..." : "Upload Canada Residency PDF Guide"}
                        </label>
                      </div>
                    </div>
                  )}

                  <div>
                    <Label className="text-[11px] font-semibold text-stone-400 block mb-1">
                      Direct Canada PDF Download URL (Optional)
                    </Label>
                    <Input
                      type="url"
                      placeholder="https://..."
                      value={settingsForm.canada_guide_pdf_url || ""}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, canada_guide_pdf_url: e.target.value })
                      }
                      className="bg-stone-950 border-stone-800 text-white text-xs font-mono"
                    />
                    <p className="text-[10px] text-stone-500 mt-1">
                      💡 Tip: In Supabase Storage, click the <strong>...</strong> next to the file
                      and choose <strong>Copy URL</strong>. Do not copy the browser address bar.
                      Or simply click <strong>Upload / Replace Canada PDF</strong> above!
                    </p>
                  </div>
                </div>

                {/* Storage setup helper tip */}
                <div className="flex items-center justify-between text-[11px] text-stone-500 px-1 pt-1">
                  <span>Need to configure Supabase Storage permissions?</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(BMS_STORAGE_FIX_SQL);
                      toast.success("Storage setup SQL copied to clipboard!");
                    }}
                    className="text-emerald-400 hover:text-emerald-300 underline font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Copy size={10} /> Copy Storage SQL Script
                  </button>
                </div>
              </div>

              {/* Setting: Device Binding & Anti-Sharing Enforcement */}
              <div className="pt-4 border-t border-stone-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <Label className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                      <Smartphone size={14} className="text-emerald-400" />
                      Single-Device Binding Enforcement
                    </Label>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Choose whether student subscriptions are strictly locked to a single device/browser.
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full self-start sm:self-auto ${
                      settingsForm.enable_device_binding === "true"
                        ? "bg-amber-950/80 text-amber-300 border border-amber-800/60"
                        : "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60"
                    }`}
                  >
                    {settingsForm.enable_device_binding === "true"
                      ? "🔒 Strict Lock Enabled"
                      : "🔓 Off (Multi-Device Allowed)"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsForm({ ...settingsForm, enable_device_binding: "false" })
                    }
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      settingsForm.enable_device_binding !== "true"
                        ? "bg-emerald-950/40 border-emerald-500 text-white shadow-xs ring-1 ring-emerald-500/30"
                        : "bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700 hover:text-stone-300"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Unlock size={13} className="text-emerald-400" />
                        Multi-Device / Flexible (Recommended)
                      </span>
                      {settingsForm.enable_device_binding !== "true" && (
                        <CheckCircle2 size={13} className="text-emerald-400" />
                      )}
                    </div>
                    <p className="text-[11px] text-stone-400 leading-relaxed">
                      Subscribers can access across their phone, laptop, and iPad. Users are never
                      locked out when browsers clear sessions or cookies.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSettingsForm({ ...settingsForm, enable_device_binding: "true" })
                    }
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      settingsForm.enable_device_binding === "true"
                        ? "bg-amber-950/40 border-amber-500 text-white shadow-xs ring-1 ring-amber-500/30"
                        : "bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700 hover:text-stone-300"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Lock size={13} className="text-amber-400" />
                        Strict Single-Device Lock
                      </span>
                      {settingsForm.enable_device_binding === "true" && (
                        <CheckCircle2 size={13} className="text-amber-400" />
                      )}
                    </div>
                    <p className="text-[11px] text-stone-400 leading-relaxed">
                      Permanently locks each reference code to the first device/browser that
                      accesses it. Other devices are blocked.
                    </p>
                  </button>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-stone-950/60 p-3 rounded-xl border border-stone-800/80">
                  <p className="text-[11px] text-stone-400">
                    Want to unlock all students who are currently locked out?
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleUnbindAllDevices}
                    className="border-stone-800 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs h-8 px-3 rounded-lg"
                  >
                    <Unlock size={12} className="mr-1.5 text-emerald-400" />
                    Unbind All User Devices Now
                  </Button>
                </div>
              </div>

              {/* Setting 4: Admin Passcode */}
              <div className="pt-4 border-t border-stone-800">
                <Label className="text-xs font-bold text-stone-200">
                  Change Admin Portal Passcode (Optional)
                </Label>
                <p className="text-xs text-stone-500 mb-2">
                  Leave blank to keep your current passcode. For security, the current passcode is
                  never sent back to the browser.
                </p>
                <Input
                  type="password"
                  placeholder="Enter new passcode to change"
                  value={settingsForm.admin_passcode}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, admin_passcode: e.target.value })
                  }
                  className="bg-stone-950 border-stone-700 text-white font-mono text-sm max-w-xs focus:border-emerald-500"
                />
              </div>

              <div className="pt-4">
                <Button
                  type="submit"
                  disabled={savingSettings}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold h-11 px-8 rounded-xl shadow-lg shadow-emerald-950/40"
                >
                  {savingSettings ? "Saving Settings..." : "Save All Settings to Supabase"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Global Accessible In-App Confirmation Modal */}
        {confirmDialog && (
          <AlertDialog
            open={confirmDialog.isOpen}
            onOpenChange={(open) => {
              if (!open && !confirmDialog.isLoading) {
                setConfirmDialog(null);
              }
            }}
          >
            <AlertDialogContent className="bg-stone-900 border border-stone-800 text-white max-w-md shadow-2xl rounded-2xl">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-base font-bold text-white flex items-center gap-2">
                  {confirmDialog.variant === "danger" && (
                    <AlertTriangle className="text-rose-500 shrink-0" size={18} />
                  )}
                  {confirmDialog.variant === "warning" && (
                    <AlertTriangle className="text-amber-500 shrink-0" size={18} />
                  )}
                  {confirmDialog.variant === "default" && (
                    <Smartphone className="text-emerald-400 shrink-0" size={18} />
                  )}
                  <span>{confirmDialog.title}</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-stone-300 text-xs leading-relaxed whitespace-pre-line pt-1">
                  {confirmDialog.description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:gap-0 mt-5 pt-3 border-t border-stone-800/80">
                <AlertDialogCancel
                  disabled={confirmDialog.isLoading}
                  onClick={() => setConfirmDialog(null)}
                  className="border-stone-700 bg-stone-800 text-stone-300 hover:bg-stone-700 hover:text-white text-xs h-9 rounded-xl font-medium"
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
                  className={`text-xs font-bold h-9 px-4 rounded-xl transition-all shadow-sm ${
                    confirmDialog.variant === "danger"
                      ? "bg-rose-600 hover:bg-rose-500 text-white"
                      : confirmDialog.variant === "warning"
                        ? "bg-amber-600 hover:bg-amber-500 text-white"
                        : "bg-emerald-600 hover:bg-emerald-500 text-white"
                  }`}
                >
                  {confirmDialog.isLoading ? (
                    <>
                      <RefreshCw size={13} className="animate-spin mr-1.5" />
                      Processing...
                    </>
                  ) : (
                    confirmDialog.confirmLabel
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </main>
    </div>
  );
}
