import { queryOptions } from "@tanstack/react-query";
import paystackMigrationSql from "../../supabase/migrations/20261226000000_paystack_and_rls_hardening.sql?raw";
import { supabase } from "@/utils/supabase";

const RESOURCES_CACHE_KEY = "bms_cached_resources_v1";
const SETTINGS_CACHE_KEY = "bms_cached_settings_v1";
const METADATA_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const RESOURCES_QUERY_KEY = ["bms", "resources"] as const;
export const SITE_SETTINGS_QUERY_KEY = ["bms", "site-settings"] as const;

export interface PathwaySubscription {
  id: string;
  created_at: string;
  reference_code: string;
  full_name: string;
  email: string;
  phone_whatsapp: string;
  pathway_id: string;
  status: "pending" | "approved" | "rejected";
  amount_paid?: string | undefined;
  amount_minor?: number | null | undefined;
  currency?: string | undefined;
  payment_provider?: string | undefined;
  paystack_reference?: string | null | undefined;
  payment_channel?: string | null | undefined;
  paid_at?: string | null | undefined;
  approved_at?: string | null | undefined;
  notes?: string | null | undefined;
  bound_device_id?: string | null | undefined;
  last_device_name?: string | null | undefined;
  last_accessed_at?: string | null | undefined;
  device_reset_count?: number | undefined;
}

export interface BmsResourceItem {
  id: string;
  title: string;
  category: string;
  resource_type: string;
  description?: string | undefined;
  file_url: string;
  filename: string;
  file_size?: string | undefined;
  is_gated: boolean;
  is_primary_guide?: boolean | undefined;
  pathway_id?: string | undefined;
  created_at: string;
}

export interface BmsSiteSettings {
  whatsapp_number: string;
  whatsapp_default_message: string;
  subscription_price: string;
  all_access_price?: string | undefined;
  single_price_ghs?: string | undefined;
  all_access_price_ghs?: string | undefined;
  admin_passcode: string;
  enable_device_binding?: string | undefined;
  guide_pdf_url?: string | undefined;
  guide_pdf_filename?: string | undefined;
  uk_guide_pdf_url?: string | undefined;
  uk_guide_pdf_filename?: string | undefined;
  australia_guide_pdf_url?: string | undefined;
  australia_guide_pdf_filename?: string | undefined;
  canada_guide_pdf_url?: string | undefined;
  canada_guide_pdf_filename?: string | undefined;
}

export const DEFAULT_SETTINGS: BmsSiteSettings = {
  whatsapp_number: "+233240241399",
  whatsapp_default_message:
    "Hello BMS! I need help with my pathway subscription. My reference code is: {code} and email: {email}.",
  subscription_price: "GHS 350",
  all_access_price: "GHS 550",
  single_price_ghs: "350",
  all_access_price_ghs: "550",
  admin_passcode: "",
  enable_device_binding: "false",
  guide_pdf_url:
    "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/1790354719791_BMS_USMLE_Residency_Pathway_PRESENTABLE__1_.pdf",
  guide_pdf_filename: "BMS_USMLE_Residency_Pathway_PRESENTABLE (1).pdf",
  uk_guide_pdf_url:
    "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-UK-Postgraduate-Pathway-Guide.pdf",
  uk_guide_pdf_filename: "BMS-UK-Postgraduate-Pathway-Guide.pdf",
  australia_guide_pdf_url:
    "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Australia-AMC-Pathway-Guide.pdf",
  australia_guide_pdf_filename: "BMS-Australia-AMC-Pathway-Guide.pdf",
  canada_guide_pdf_url:
    "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Canada-Residency-Pathway-Guide.pdf",
  canada_guide_pdf_filename: "BMS-Canada-Residency-Pathway-Guide.pdf",
};

export const ADMIN_SESSION_KEY = "bms_admin_session_auth";
export const ADMIN_PASSCODE_SESSION_KEY = "bms_admin_session_passcode";
export const SUBSCRIPTION_UPDATED_EVENT = "bms:subscription-updated";
export const RESOURCES_UPDATED_EVENT = "bms:resources-updated";
export const OPEN_RESTORE_ACCESS_EVENT = "bms:open-restore-access";

export function getPathwayDisplayName(pathwayId?: string): string {
  switch ((pathwayId || "").toLowerCase().trim()) {
    case "us-residency":
    case "usmle":
      return "U.S. Residency Pathway";
    case "uk-residency":
    case "uk-plab":
      return "U.K. PLAB Pathway";
    case "uk-postgraduate":
    case "postgraduate":
      return "UK Postgraduate Studies Pathway";
    case "australia-residency":
    case "amc":
    case "australia":
      return "Australian Medical Pathway";
    case "canada-residency":
    case "carms":
    case "canada":
      return "Canadian Medical Pathway (CaRMS)";
    default:
      return "All-Access Pass";
  }
}

export function isSyntheticPaystackEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase().endsWith("@pay.beyondmedicalschool.com");
}

export function readCachedResources(): BmsResourceItem[] | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(RESOURCES_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: unknown };
    if (
      typeof parsed?.savedAt !== "number" ||
      !Array.isArray(parsed.data) ||
      Date.now() - parsed.savedAt >= METADATA_CACHE_MAX_AGE_MS
    ) {
      return undefined;
    }
    return parsed.data as BmsResourceItem[];
  } catch {
    return undefined;
  }
}

export function writeCachedResources(items: BmsResourceItem[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      RESOURCES_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data: items }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedResources(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(RESOURCES_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function readCachedSiteSettings(): BmsSiteSettings | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: Partial<BmsSiteSettings> };
    if (
      typeof parsed?.savedAt !== "number" ||
      !parsed.data ||
      typeof parsed.data !== "object" ||
      Date.now() - parsed.savedAt >= METADATA_CACHE_MAX_AGE_MS
    ) {
      return undefined;
    }
    return {
      ...DEFAULT_SETTINGS,
      ...parsed.data,
      admin_passcode: "",
    };
  } catch {
    return undefined;
  }
}

export function writeCachedSiteSettings(settings: BmsSiteSettings): void {
  if (typeof window === "undefined") return;
  try {
    const safeSettings: BmsSiteSettings = {
      ...settings,
      admin_passcode: "",
    };
    localStorage.setItem(
      SETTINGS_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data: safeSettings }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedSiteSettings(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(SETTINGS_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function notifyResourcesUpdated(): void {
  if (typeof window === "undefined") return;
  clearCachedResources();
  window.dispatchEvent(new CustomEvent(RESOURCES_UPDATED_EVENT));
}

export function getStoredAdminPasscode(): string {
  if (typeof sessionStorage === "undefined") return "";
  return sessionStorage.getItem(ADMIN_PASSCODE_SESSION_KEY) || "";
}

export function setStoredAdminPasscode(passcode: string): void {
  if (typeof sessionStorage === "undefined") return;
  if (passcode) {
    sessionStorage.setItem(ADMIN_PASSCODE_SESSION_KEY, passcode);
  } else {
    sessionStorage.removeItem(ADMIN_PASSCODE_SESSION_KEY);
  }
}

export function notifySubscriptionUpdated(): void {
  if (typeof window === "undefined") return;
  invalidateSubscriptionValidationCache();
  window.dispatchEvent(new CustomEvent(SUBSCRIPTION_UPDATED_EVENT));
}

export async function verifyAdminPasscode(passcode: string): Promise<{
  valid: boolean;
  error?: string;
}> {
  const clean = passcode.trim();
  if (!clean) return { valid: false, error: "Please enter the admin passcode." };
  if (!supabase) return { valid: false, error: "Database client is not initialized." };

  try {
    const { data, error } = await supabase.rpc("bms_admin_verify_passcode", {
      p_admin_passcode: clean,
    });
    if (error) {
      return { valid: false, error: error.message };
    }
    return { valid: data === true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Could not verify passcode.",
    };
  }
}

/**
 * Extracts the storage file path within 'pathway-guides' bucket
 * from a full Supabase URL, relative path, or filename.
 */
export function extractStoragePath(url: string, filename?: string): string {
  if (url) {
    const match = url.match(/pathway-guides\/(.+?)(\?.*)?$/);
    if (match && match[1]) {
      return decodeURIComponent(match[1]);
    }
    if (url.startsWith("guides/") || url.startsWith("resources/")) return url;
  }
  const f = (filename || url || "").toLowerCase();
  if (f.includes("obgyn") || f.includes("ghana") || f.includes("obstetrics") || f.includes("gynaecology")) {
    return "guides/BMS-Ghana-OBGYN-Residency-Pathway-Guide.pdf";
  }
  if (f.includes("postgrad") || f.includes("uk-pg") || f.includes("uk") || f.includes("plab")) {
    return "guides/BMS-UK-Postgraduate-Pathway-Guide.pdf";
  }
  if (f.includes("amc") || f.includes("australia")) {
    return "guides/BMS-Australia-AMC-Pathway-Guide.pdf";
  }
  if (f.includes("canada") || f.includes("carms") || f.includes("mccqe")) {
    return "guides/BMS-Canada-Residency-Pathway-Guide.pdf";
  }
  return "guides/1790354719791_BMS_USMLE_Residency_Pathway_PRESENTABLE__1_.pdf";
}

/**
 * Validates session authorization and generates a temporary Supabase Signed URL
 * (expires in 120 seconds) for private storage downloads.
 */
export async function getSecureDownloadUrl(
  rawUrl: string,
  filename: string,
  targetPathwayId?: string,
): Promise<{ success: boolean; downloadUrl?: string; error?: string }> {
  if (typeof window === "undefined") {
    return { success: false, error: "SSR context not supported" };
  }

  // 1. Verify access: Check if admin is authenticated or subscriber has valid approved session
  const isAdmin =
    typeof sessionStorage !== "undefined" &&
    sessionStorage.getItem(ADMIN_SESSION_KEY) === "authenticated";

  if (!isAdmin && targetPathwayId) {
    const check = await validateActiveSubscription(targetPathwayId);
    if (!check.isValid) {
      return {
        success: false,
        error: check.reason || "Active verified subscription required to download this guide.",
      };
    }
  }

  // 2. Extract storage path and request temporary signed URL (expires in 120 seconds)
  const storagePath = extractStoragePath(rawUrl, filename);

  try {
    if (supabase) {
      const { data, error } = await supabase.storage
        .from("pathway-guides")
        .createSignedUrl(storagePath, 120);

      if (!error && data?.signedUrl) {
        return { success: true, downloadUrl: data.signedUrl };
      }
      if (error) {
        console.warn(`Could not generate signed URL for "${storagePath}":`, error.message);
        // Try fallback storage paths if standard one had NoSuchKey
        const altPaths: string[] = [];
        if (storagePath.toLowerCase().includes("obgyn") || storagePath.toLowerCase().includes("ghana")) {
          altPaths.push("guides/BMS-Ghana-OBGYN-Residency-Pathway-Guide.pdf");
        } else if (storagePath.toLowerCase().includes("canada") || storagePath.toLowerCase().includes("carms")) {
          altPaths.push("guides/BMS-Canada-Residency-Pathway-Guide.pdf", "guides/BMS_Canada_IMG_Residency_Pathway_Guide.pdf");
        } else if (storagePath.toLowerCase().includes("australia") || storagePath.toLowerCase().includes("amc")) {
          altPaths.push("guides/BMS-Australia-AMC-Pathway-Guide.pdf", "guides/BMS_AMC_Standard_Pathway_COMPLETE_GUIDE.pdf");
        } else if (storagePath.toLowerCase().includes("plab") || storagePath.toLowerCase().includes("uk") || storagePath.toLowerCase().includes("postgrad")) {
          altPaths.push("guides/BMS-UK-Postgraduate-Pathway-Guide.pdf", "guides/BMS_PLAB_Pathway_Complete Guide.pdf", "guides/BMS-UK-PLAB-Pathway-Guide.pdf");
        } else if (storagePath.toLowerCase().includes("usmle") || storagePath.toLowerCase().includes("us-")) {
          altPaths.push("guides/1790354719791_BMS_USMLE_Residency_Pathway_PRESENTABLE__1_.pdf", "guides/BMS-US-Residency-Pathway-Guide.pdf");
        }

        for (const alt of altPaths) {
          if (alt === storagePath) continue;
          const { data: altData, error: altErr } = await supabase.storage
            .from("pathway-guides")
            .createSignedUrl(alt, 120);
          if (!altErr && altData?.signedUrl) {
            return { success: true, downloadUrl: altData.signedUrl };
          }
        }
      }
    }
  } catch (err) {
    console.warn("Signed URL creation exception, falling back to direct URL:", err);
  }

  // Only fall back to genuinely external URLs that are not private storage paths
  if (
    rawUrl.startsWith("https://") &&
    !rawUrl.includes("/pathway-guides/")
  ) {
    return { success: true, downloadUrl: rawUrl };
  }

  return {
    success: false,
    error: "Could not load protected document from secure storage. Please try again.",
  };
}

/**
 * Triggers a secure direct browser file download using a temporary Signed URL and blob fetch.
 * Protects private files and prevents cross-origin navigation leaks or downloading error strings.
 */
export async function triggerFileDownload(
  url: string,
  filename: string,
  targetPathwayId?: string,
): Promise<boolean> {
  if (typeof window === "undefined") return false;

  // Obtain temporary signed URL (verified against active subscription or admin session)
  const secureResult = await getSecureDownloadUrl(url, filename, targetPathwayId);
  if (!secureResult.success || !secureResult.downloadUrl) {
    console.error("Download blocked:", secureResult.error);
    return false;
  }

  const safeUrl = secureResult.downloadUrl;

  const saveBlobAsFile = (blob: Blob, name: string) => {
    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => window.URL.revokeObjectURL(objectUrl), 2500);
  };

  const tryFetchAndDownload = async (fetchUrl: string): Promise<boolean> => {
    try {
      const res = await fetch(fetchUrl, { mode: "cors" });
      if (!res.ok) return false;
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("application/json")) {
        return false;
      }
      const blob = await res.blob();
      if (blob.size < 400) {
        const text = await blob.text();
        if (text.includes("error") || text.includes("statusCode") || text.includes("NoSuchBucket")) {
          return false;
        }
      }
      saveBlobAsFile(blob, filename);
      return true;
    } catch {
      return false;
    }
  };

  // 1. Try downloading from secure signed storage URL
  const primaryOk = await tryFetchAndDownload(safeUrl);
  if (primaryOk) return true;

  // 2. Do not trigger anchor download on raw Supabase public URL if bucket is private
  if (safeUrl.includes("/storage/v1/object/public/pathway-guides/")) {
    console.error("Download failed: storage object unavailable and bucket is private.");
    return false;
  }

  // Fallback anchor trigger for external resources
  try {
    const link = document.createElement("a");
    link.href = safeUrl;
    link.download = filename;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}


const LOCAL_STORAGE_KEY = "bms_usmle_subscription_session";
const MULTI_STORAGE_KEY = "bms_pathway_sessions_v2";
const ALL_ACCESS_STORAGE_KEY = "bms_all_access_session";
const DEVICE_STORAGE_KEY = "bms_device_fingerprint_v1";

/**
 * Returns or generates a persistent device ID unique to this physical device/browser.
 * Prevents account sharing across multiple users or different devices.
 */
export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "server-context";
  let id = localStorage.getItem(DEVICE_STORAGE_KEY);
  if (!id) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      id = "dev_" + crypto.randomUUID();
    } else {
      id = "dev_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 10);
    }
    localStorage.setItem(DEVICE_STORAGE_KEY, id);
  }
  return id;
}

/**
 * Detects an intuitive, user-friendly device & browser name for admin audit logs.
 * Example: "Chrome on Mac", "Safari on iPhone", "Edge on Windows PC"
 */
export function getDeviceFriendlyName(): string {
  if (typeof window === "undefined" || !navigator) return "Unknown Device";
  const ua = navigator.userAgent;

  let os = "Device";
  if (/Windows/i.test(ua)) os = "Windows PC";
  else if (/Macintosh|Mac OS/i.test(ua)) os = "Mac";
  else if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/Edg/i.test(ua)) browser = "Edge";
  else if (/Chrome|CriOS/i.test(ua)) browser = "Chrome";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";

  return `${browser} on ${os}`;
}

// ---------------------------------------------------------------------------
// 1. SETTINGS HELPERS
// ---------------------------------------------------------------------------

export async function getSiteSettings(): Promise<BmsSiteSettings> {
  const settings: BmsSiteSettings = { ...DEFAULT_SETTINGS };

  try {
    if (!supabase) return settings;

    const { data, error } = await supabase.from("bms_settings").select("key, value");

    if (error) {
      console.warn("Could not load settings from Supabase, using defaults:", error.message);
      return settings;
    }

    if (data && data.length > 0) {
      const presentKeys = new Set<string>();
      data.forEach((row: { key: string; value: string }) => {
        presentKeys.add(row.key);
        if (row.key in settings) {
          (settings as unknown as Record<string, string>)[row.key] = row.value;
        }
      });

      if (!presentKeys.has("single_price_ghs")) {
        const match = settings.subscription_price?.match(/GHS\s*([0-9]+(?:\.[0-9]+)?)/i);
        if (match && match[1]) {
          settings.single_price_ghs = match[1];
        }
      }
      if (!presentKeys.has("all_access_price_ghs")) {
        const match = settings.all_access_price?.match(/GHS\s*([0-9]+(?:\.[0-9]+)?)/i);
        if (match && match[1]) {
          settings.all_access_price_ghs = match[1];
        }
      }
    }

    // Sanitize any accidentally pasted Supabase dashboard URLs
    if (settings.uk_guide_pdf_url && settings.uk_guide_pdf_url.includes("supabase.com/dashboard")) {
      settings.uk_guide_pdf_url = DEFAULT_SETTINGS.uk_guide_pdf_url;
    }
    if (settings.guide_pdf_url && settings.guide_pdf_url.includes("supabase.com/dashboard")) {
      settings.guide_pdf_url = DEFAULT_SETTINGS.guide_pdf_url;
    }

    if (data && data.length > 0) {
      writeCachedSiteSettings(settings);
    }
  } catch (err) {
    console.warn("Error fetching bms_settings:", err);
  }

  return settings;
}

export async function updateSiteSetting(
  key: keyof BmsSiteSettings | string,
  value: string,
  adminPasscode?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) {
      return { success: false, error: "Admin session expired. Please sign in again." };
    }

    const { data, error } = await supabase.rpc("bms_admin_upsert_setting", {
      p_admin_passcode: passcode,
      p_key: String(key),
      p_value: value,
    });

    if (error) {
      console.error(`Error updating setting ${key}:`, error);
      return { success: false, error: error.message };
    }

    if (data && data.success === false) {
      return { success: false, error: data.error || "Invalid admin passcode" };
    }

    clearCachedSiteSettings();
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error saving setting";
    console.error(`Exception updating setting ${key}:`, err);
    return { success: false, error: msg };
  }
}

export async function checkDatabaseSetup(): Promise<{
  tablesExist: boolean;
  missingTables: string[];
  error?: string | undefined;
}> {
  try {
    if (!supabase) {
      return {
        tablesExist: false,
        missingTables: ["bms_settings", "pathway_subscriptions"],
        error: "No connection",
      };
    }

    const missing: string[] = [];

    const { error: settingsErr } = await supabase.from("bms_settings").select("key").limit(1);
    if (
      settingsErr &&
      (settingsErr.code === "PGRST205" || settingsErr.message.includes("schema cache"))
    ) {
      missing.push("bms_settings");
    }

    const { error: rpcErr } = await supabase.rpc("bms_verify_subscription", {
      p_query: "__healthcheck__",
    });
    if (
      rpcErr &&
      (rpcErr.code === "PGRST202" ||
        rpcErr.message.includes("schema cache") ||
        rpcErr.message.includes("bms_verify_subscription"))
    ) {
      missing.push("pathway_subscriptions (Paystack migration RPCs)");
    }

    return {
      tablesExist: missing.length === 0,
      missingTables: missing,
      error: settingsErr?.message || rpcErr?.message,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Database check failed";
    return {
      tablesExist: false,
      missingTables: ["bms_settings", "pathway_subscriptions"],
      error: msg,
    };
  }
}

export async function uploadGuidePdf(
  file: File,
): Promise<{ success: boolean; url?: string; filename?: string; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const cleanBaseName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const filePath = `guides/${Date.now()}_${cleanBaseName}`;

    // Upload to Supabase Storage bucket 'pathway-guides'
    const { error: uploadError } = await supabase.storage
      .from("pathway-guides")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data } = supabase.storage.from("pathway-guides").getPublicUrl(filePath);
    const publicUrl = data.publicUrl;

    // Save in settings table
    await updateSiteSetting("guide_pdf_url", publicUrl);
    await updateSiteSetting("guide_pdf_filename", file.name);

    // Also register in resource library as primary guide
    let sizeFormatted = "";
    if (file.size < 1024 * 1024) {
      sizeFormatted = `${Math.round(file.size / 1024)} KB`;
    } else {
      sizeFormatted = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    }

    await saveUploadedResource({
      title: "Complete U.S. Residency Pathway Guide",
      category: "U.S. Residency",
      resource_type: "Complete Guide",
      description:
        "Comprehensive 14-stage roadmap for IMGs: USMLE Step 1 & 2 CK, ECFMG Certification, Intealth, ERAS, and NRMP Match.",
      file_url: publicUrl,
      filename: file.name,
      file_size: sizeFormatted,
      is_gated: true,
      is_primary_guide: true,
      pathway_id: "us-residency",
    });

    return { success: true, url: publicUrl, filename: file.name };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to upload file";
    return { success: false, error: msg };
  }
}

export async function uploadUkGuidePdf(
  file: File,
): Promise<{ success: boolean; url?: string; filename?: string; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const cleanBaseName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const filePath = `guides/uk_${Date.now()}_${cleanBaseName}`;

    const { error: uploadError } = await supabase.storage
      .from("pathway-guides")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data } = supabase.storage.from("pathway-guides").getPublicUrl(filePath);
    const publicUrl = data.publicUrl;

    await updateSiteSetting("uk_guide_pdf_url", publicUrl);
    await updateSiteSetting("uk_guide_pdf_filename", file.name);

    let sizeFormatted = "";
    if (file.size < 1024 * 1024) {
      sizeFormatted = `${Math.round(file.size / 1024)} KB`;
    } else {
      sizeFormatted = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    }

    await saveUploadedResource({
      title: "Complete U.K. PLAB Pathway Guide",
      category: "U.K. PLAB",
      resource_type: "Complete Guide",
      description:
        "Official step-by-step roadmap covering PMQ checking, English proficiency (OET/IELTS), EPIC verification, PLAB 1 & 2, GMC registration, and NHS jobs.",
      file_url: publicUrl,
      filename: file.name,
      file_size: sizeFormatted,
      is_gated: true,
      is_primary_guide: true,
      pathway_id: "uk-residency",
    });

    return { success: true, url: publicUrl, filename: file.name };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to upload file";
    return { success: false, error: msg };
  }
}

export async function uploadAustraliaGuidePdf(
  file: File,
): Promise<{ success: boolean; url?: string; filename?: string; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const cleanBaseName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const filePath = `guides/australia_${Date.now()}_${cleanBaseName}`;

    const { error: uploadError } = await supabase.storage
      .from("pathway-guides")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data } = supabase.storage.from("pathway-guides").getPublicUrl(filePath);
    const publicUrl = data.publicUrl;

    await updateSiteSetting("australia_guide_pdf_url", publicUrl);
    await updateSiteSetting("australia_guide_pdf_filename", file.name);

    let sizeFormatted = "";
    if (file.size < 1024 * 1024) {
      sizeFormatted = `${Math.round(file.size / 1024)} KB`;
    } else {
      sizeFormatted = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    }

    await saveUploadedResource({
      title: "Complete Australian Medical Pathway Guide",
      category: "Australia AMC",
      resource_type: "Complete Guide",
      description:
        "Official step-by-step roadmap for IMGs: AMC CAT MCQ, AMC Clinical / WBA, Primary Source Verification, AHPRA Registration, Supervised Practice, and Specialist Training.",
      file_url: publicUrl,
      filename: file.name,
      file_size: sizeFormatted,
      is_gated: true,
      is_primary_guide: true,
      pathway_id: "australia-residency",
    });

    return { success: true, url: publicUrl, filename: file.name };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to upload file";
    return { success: false, error: msg };
  }
}

export async function uploadCanadaGuidePdf(
  file: File,
): Promise<{ success: boolean; url?: string; filename?: string; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const cleanBaseName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const filePath = `guides/canada_${Date.now()}_${cleanBaseName}`;

    const { error: uploadError } = await supabase.storage
      .from("pathway-guides")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data } = supabase.storage.from("pathway-guides").getPublicUrl(filePath);
    const publicUrl = data.publicUrl;

    await updateSiteSetting("canada_guide_pdf_url", publicUrl);
    await updateSiteSetting("canada_guide_pdf_filename", file.name);

    let sizeFormatted = "";
    if (file.size < 1024 * 1024) {
      sizeFormatted = `${Math.round(file.size / 1024)} KB`;
    } else {
      sizeFormatted = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    }

    await saveUploadedResource({
      title: "Complete Canada Residency Pathway Guide (CaRMS)",
      category: "Canada CaRMS",
      resource_type: "Complete Guide",
      description:
        "Official step-by-step roadmap for IMGs: PMQ check, physiciansapply.ca, credential verification, MCCQE Part I, NAC OSCE, provincial eligibility, and CaRMS match.",
      file_url: publicUrl,
      filename: file.name,
      file_size: sizeFormatted,
      is_gated: true,
      is_primary_guide: true,
      pathway_id: "canada-residency",
    });

    return { success: true, url: publicUrl, filename: file.name };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to upload file";
    return { success: false, error: msg };
  }
}

export async function uploadAnyResourceFile(
  file: File,
  folder = "resources",
): Promise<{
  success: boolean;
  url?: string;
  filename?: string;
  sizeFormatted?: string;
  error?: string;
}> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const cleanBaseName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const filePath = `${folder}/${Date.now()}_${cleanBaseName}`;

    let sizeFormatted = "";
    if (file.size < 1024 * 1024) {
      sizeFormatted = `${Math.round(file.size / 1024)} KB`;
    } else {
      sizeFormatted = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    }

    const { error: uploadError } = await supabase.storage
      .from("pathway-guides")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data } = supabase.storage.from("pathway-guides").getPublicUrl(filePath);
    return {
      success: true,
      url: data.publicUrl,
      filename: file.name,
      sizeFormatted,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to upload file";
    return { success: false, error: msg };
  }
}

function normalizeResourceCategory(item: BmsResourceItem): BmsResourceItem {
  const titleLower = (item.title || "").toLowerCase();
  const catLower = (item.category || "").toLowerCase().trim();

  if (
    titleLower.includes("uk postgraduate") ||
    catLower === "uk postgraduate" ||
    item.pathway_id === "uk-postgraduate"
  ) {
    return { ...item, category: "Postgraduate Training" };
  }

  if (
    (titleLower.includes("ghana") && titleLower.includes("residency")) ||
    titleLower.includes("ophthalmology")
  ) {
    return { ...item, category: "Ghana Residency" };
  }

  return item;
}

export async function getAllUploadedResources(): Promise<BmsResourceItem[]> {
  try {
    if (!supabase) return [];

    // 1. Primary authoritative source: public.bms_resources (single query)
    const { data: tableData, error: tableErr } = await supabase
      .from("bms_resources")
      .select("*")
      .order("is_primary_guide", { ascending: false })
      .order("created_at", { ascending: false });

    if (!tableErr && Array.isArray(tableData)) {
      const sanitizedTable = (tableData as BmsResourceItem[]).map((item) => {
        let safeUrl = item.file_url;
        if (!safeUrl || safeUrl.includes("supabase.com/dashboard")) {
          if (item.pathway_id === "uk-residency" || item.pathway_id === "uk-postgraduate") {
            safeUrl =
              "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-UK-Postgraduate-Pathway-Guide.pdf";
          } else if (
            item.pathway_id === "australia-residency" ||
            item.category === "Australia AMC" ||
            item.category === "Australian Medical"
          ) {
            safeUrl =
              "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Australia-AMC-Pathway-Guide.pdf";
          } else if (
            item.pathway_id === "canada-residency" ||
            item.category === "Canada CaRMS" ||
            item.category === "Canadian Medical"
          ) {
            safeUrl =
              "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Canada-Residency-Pathway-Guide.pdf";
          } else {
            safeUrl =
              "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/1790354719791_BMS_USMLE_Residency_Pathway_PRESENTABLE__1_.pdf";
          }
        }
        return normalizeResourceCategory({ ...item, file_url: safeUrl });
      });
      writeCachedResources(sanitizedTable);
      return sanitizedTable;
    }

    if (tableErr) {
      console.warn(
        "public.bms_resources unavailable, falling back to bms_settings JSON:",
        tableErr.message,
      );
    }

    // 2. Legacy fallback ONLY if public.bms_resources table does not exist or errored
    const { data: settingData } = await supabase
      .from("bms_settings")
      .select("value")
      .eq("key", "bms_uploaded_resources")
      .single();

    let list: BmsResourceItem[] = [];
    if (settingData?.value) {
      try {
        list = JSON.parse(settingData.value);
      } catch (e) {
        console.warn("Failed to parse bms_uploaded_resources JSON:", e);
      }
    }

    // 3. Ensure primary guide_pdf_url from bms_settings is accounted for
    const { data: guideUrlRow } = await supabase
      .from("bms_settings")
      .select("value")
      .eq("key", "guide_pdf_url")
      .single();

    if (guideUrlRow?.value && guideUrlRow.value.trim().length > 0) {
      const primaryUrl = guideUrlRow.value.trim();
      const hasMatch = list.some(
        (item) =>
          item.file_url === primaryUrl ||
          (item.is_primary_guide &&
            (item.pathway_id === "us-residency" || item.category === "U.S. Residency")),
      );

      if (!hasMatch) {
        const { data: guideNameRow } = await supabase
          .from("bms_settings")
          .select("value")
          .eq("key", "guide_pdf_filename")
          .single();

        const defaultPrimary: BmsResourceItem = {
          id: "primary-residency-guide",
          title: "Complete U.S. Residency Pathway Guide",
          category: "U.S. Residency",
          resource_type: "Complete Guide",
          description:
            "Comprehensive 14-stage roadmap for IMGs: USMLE Step 1 & 2 CK, ECFMG Certification, Intealth, ERAS, and NRMP Match.",
          file_url: primaryUrl,
          filename: guideNameRow?.value || "BMS-US-Residency-Pathway-Guide.pdf",
          file_size: "PDF Guide",
          is_gated: true,
          is_primary_guide: true,
          pathway_id: "us-residency",
          created_at: new Date().toISOString(),
        };
        list.unshift(defaultPrimary);
      }
    }

    // Also check for separate U.K. PLAB primary guide
    const { data: ukGuideUrlRow } = await supabase
      .from("bms_settings")
      .select("value")
      .eq("key", "uk_guide_pdf_url")
      .single();

    if (ukGuideUrlRow?.value && ukGuideUrlRow.value.trim().length > 0) {
      const primaryUkUrl = ukGuideUrlRow.value.trim();
      const hasMatch = list.some(
        (item) =>
          item.file_url === primaryUkUrl ||
          (item.is_primary_guide &&
            (item.pathway_id === "uk-residency" || item.category === "U.K. PLAB")),
      );

      if (!hasMatch) {
        const { data: ukGuideNameRow } = await supabase
          .from("bms_settings")
          .select("value")
          .eq("key", "uk_guide_pdf_filename")
          .single();

        const defaultUkPrimary: BmsResourceItem = {
          id: "primary-uk-guide",
          title: "Complete UK Postgraduate Studies Pathway Guide",
          category: "Postgraduate Training",
          resource_type: "Complete Guide",
          description:
            "A practical step-by-step guide from preparing your documents to university admission in the UK.",
          file_url: primaryUkUrl,
          filename: ukGuideNameRow?.value || "BMS-UK-Postgraduate-Pathway-Guide.pdf",
          file_size: "1.4 MB",
          is_gated: true,
          is_primary_guide: true,
          pathway_id: "uk-residency",
          created_at: new Date().toISOString(),
        };
        list.unshift(defaultUkPrimary);
      }
    }

    // Also check for separate Australia AMC primary guide
    const { data: ausGuideUrlRow } = await supabase
      .from("bms_settings")
      .select("value")
      .eq("key", "australia_guide_pdf_url")
      .single();

    const primaryAusUrl =
      ausGuideUrlRow?.value && ausGuideUrlRow.value.trim().length > 0
        ? ausGuideUrlRow.value.trim()
        : "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Australia-AMC-Pathway-Guide.pdf";

    const hasAusMatch = list.some(
      (item) =>
        item.file_url === primaryAusUrl ||
        (item.is_primary_guide &&
          (item.pathway_id === "australia-residency" ||
            item.category === "Australia AMC" ||
            item.category === "Australian Medical")),
    );

    if (!hasAusMatch) {
      const { data: ausGuideNameRow } = await supabase
        .from("bms_settings")
        .select("value")
        .eq("key", "australia_guide_pdf_filename")
        .single();

      const defaultAusPrimary: BmsResourceItem = {
        id: "primary-australia-amc-guide",
        title: "Complete Australian Medical Pathway Guide",
        category: "Australia AMC",
        resource_type: "Complete Guide",
        description:
          "Official step-by-step roadmap for IMGs: AMC CAT MCQ, AMC Clinical / WBA, Primary Source Verification, AHPRA Registration, Supervised Practice, and Specialist Training.",
        file_url: primaryAusUrl,
        filename: ausGuideNameRow?.value || "BMS-Australia-AMC-Pathway-Guide.pdf",
        file_size: "426 KB",
        is_gated: true,
        is_primary_guide: true,
        pathway_id: "australia-residency",
        created_at: new Date().toISOString(),
      };
      list.unshift(defaultAusPrimary);
    }

    const { data: canGuideUrlRow } = await supabase
      .from("bms_settings")
      .select("value")
      .eq("key", "canada_guide_pdf_url")
      .single();

    const primaryCanUrl =
      canGuideUrlRow?.value && canGuideUrlRow.value.trim().length > 0
        ? canGuideUrlRow.value.trim()
        : "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Canada-Residency-Pathway-Guide.pdf";

    const hasCanMatch = list.some(
      (item) =>
        item.file_url === primaryCanUrl ||
        (item.is_primary_guide &&
          (item.pathway_id === "canada-residency" ||
            item.category === "Canada CaRMS" ||
            item.category === "Canadian Medical")),
    );

    if (!hasCanMatch) {
      const { data: canGuideNameRow } = await supabase
        .from("bms_settings")
        .select("value")
        .eq("key", "canada_guide_pdf_filename")
        .single();

      const defaultCanPrimary: BmsResourceItem = {
        id: "primary-canada-carms-guide",
        title: "Complete Canada Residency Pathway Guide (CaRMS)",
        category: "Canada CaRMS",
        resource_type: "Complete Guide",
        description:
          "Official step-by-step roadmap for IMGs: PMQ check, physiciansapply.ca, credential verification, MCCQE Part I, NAC OSCE, provincial eligibility, and CaRMS match.",
        file_url: primaryCanUrl,
        filename: canGuideNameRow?.value || "BMS-Canada-Residency-Pathway-Guide.pdf",
        file_size: "480 KB",
        is_gated: true,
        is_primary_guide: true,
        pathway_id: "canada-residency",
        created_at: new Date().toISOString(),
      };
      list.unshift(defaultCanPrimary);
    }

    const sanitizedList = list.map((item) => {
      let safeUrl = item.file_url;
      if (!safeUrl || safeUrl.includes("supabase.com/dashboard")) {
        if (item.pathway_id === "uk-residency" || item.category === "U.K. PLAB") {
          safeUrl =
            "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS_PLAB_Pathway_Complete%20Guide.pdf";
        } else if (
          item.pathway_id === "australia-residency" ||
          item.category === "Australia AMC" ||
          item.category === "Australian Medical"
        ) {
          safeUrl =
            "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Australia-AMC-Pathway-Guide.pdf";
        } else if (
          item.pathway_id === "canada-residency" ||
          item.category === "Canada CaRMS" ||
          item.category === "Canadian Medical"
        ) {
          safeUrl =
            "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Canada-Residency-Pathway-Guide.pdf";
        } else {
          safeUrl =
            "https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/1790354719791_BMS_USMLE_Residency_Pathway_PRESENTABLE__1_.pdf";
        }
      }
      return {
        ...item,
        file_url: safeUrl,
      };
    });

    return sanitizedList.map(normalizeResourceCategory);
  } catch (err) {
    console.warn("Error fetching uploaded resources:", err);
    return [];
  }
}

export async function saveUploadedResource(
  item: Omit<BmsResourceItem, "id" | "created_at">,
): Promise<{ success: boolean; item?: BmsResourceItem; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database not connected" };

    const newItem: BmsResourceItem = {
      ...item,
      id: "res_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      created_at: new Date().toISOString(),
    };

    const existing = await getAllUploadedResources();

    if (newItem.is_primary_guide) {
      const isUk = newItem.pathway_id === "uk-residency" || newItem.category === "U.K. PLAB";
      const isAus =
        newItem.pathway_id === "australia-residency" ||
        newItem.category === "Australia AMC" ||
        newItem.category === "Australian Medical";
      const isCan =
        newItem.pathway_id === "canada-residency" ||
        newItem.category === "Canada CaRMS" ||
        newItem.category === "Canadian Medical";

      existing.forEach((r) => {
        const rIsUk = r.pathway_id === "uk-residency" || r.category === "U.K. PLAB";
        const rIsAus =
          r.pathway_id === "australia-residency" ||
          r.category === "Australia AMC" ||
          r.category === "Australian Medical";
        const rIsCan =
          r.pathway_id === "canada-residency" ||
          r.category === "Canada CaRMS" ||
          r.category === "Canadian Medical";

        if (
          (isUk && rIsUk) ||
          (isAus && rIsAus) ||
          (isCan && rIsCan) ||
          (!isUk && !isAus && !isCan && !rIsUk && !rIsAus && !rIsCan)
        ) {
          r.is_primary_guide = false;
        }
      });
      if (isUk) {
        await updateSiteSetting("uk_guide_pdf_url", newItem.file_url);
        await updateSiteSetting("uk_guide_pdf_filename", newItem.filename);
      } else if (isAus) {
        await updateSiteSetting("australia_guide_pdf_url", newItem.file_url);
        await updateSiteSetting("australia_guide_pdf_filename", newItem.filename);
      } else if (isCan) {
        await updateSiteSetting("canada_guide_pdf_url", newItem.file_url);
        await updateSiteSetting("canada_guide_pdf_filename", newItem.filename);
      } else {
        await updateSiteSetting("guide_pdf_url", newItem.file_url);
        await updateSiteSetting("guide_pdf_filename", newItem.filename);
      }
    }

    const updatedList = [newItem, ...existing.filter((r) => r.id !== newItem.id)];

    // 1. Primary write: public.bms_resources via passcode-gated admin RPC
    const adminPasscode = getStoredAdminPasscode();
    if (!adminPasscode) {
      return { success: false, error: "Admin session expired. Please sign in again." };
    }

    const resourcePayload = {
      id: newItem.id,
      title: newItem.title,
      category: newItem.category,
      resource_type: newItem.resource_type,
      description: newItem.description || "",
      file_url: newItem.file_url,
      filename: newItem.filename,
      file_size: newItem.file_size || "",
      is_gated: newItem.is_gated,
      is_primary_guide: !!newItem.is_primary_guide,
      pathway_id: newItem.pathway_id || "all-pathways",
      created_at: newItem.created_at,
    };

    const { data: rpcData, error: rpcErr } = await supabase.rpc("bms_admin_upsert_resource", {
      p_admin_passcode: adminPasscode,
      p_resource: resourcePayload,
    });

    if (rpcErr || (rpcData && rpcData.success === false)) {
      const msg = rpcErr?.message || rpcData?.error || "Failed to save resource";
      console.error("Error saving resource via bms_admin_upsert_resource:", msg);
      return { success: false, error: msg };
    }

    if (newItem.is_primary_guide) {
      await supabase.rpc("bms_admin_set_primary_resource", {
        p_admin_passcode: adminPasscode,
        p_resource_id: newItem.id,
      });
    }

    // 2. Mirror to bms_settings JSON so legacy fallback stays synced
    await updateSiteSetting("bms_uploaded_resources", JSON.stringify(updatedList));
    notifyResourcesUpdated();

    return { success: true, item: newItem };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save resource";
    return { success: false, error: msg };
  }
}

export async function deleteUploadedResource(id: string): Promise<boolean> {
  try {
    if (!supabase) return false;

    const adminPasscode = getStoredAdminPasscode();
    if (!adminPasscode) return false;

    const { data: rpcData, error: rpcErr } = await supabase.rpc("bms_admin_delete_resource", {
      p_admin_passcode: adminPasscode,
      p_resource_id: id,
    });
    if (rpcErr || (rpcData && rpcData.success === false)) {
      console.error("Error deleting resource via RPC:", rpcErr?.message || rpcData?.error);
      return false;
    }

    const existing = await getAllUploadedResources();
    const target = existing.find((r) => r.id === id);
    const updated = existing.filter((r) => r.id !== id);

    if (target?.is_primary_guide) {
      const isUk = target.pathway_id === "uk-residency" || target.category === "U.K. PLAB";
      const isAus =
        target.pathway_id === "australia-residency" ||
        target.category === "Australia AMC" ||
        target.category === "Australian Medical";
      const isCan =
        target.pathway_id === "canada-residency" ||
        target.category === "Canada CaRMS" ||
        target.category === "Canadian Medical";

      if (isUk) {
        const nextUkPrimary = updated.find(
          (r) => r.pathway_id === "uk-residency" || r.category === "U.K. PLAB",
        );
        if (nextUkPrimary) {
          nextUkPrimary.is_primary_guide = true;
          await updateSiteSetting("uk_guide_pdf_url", nextUkPrimary.file_url);
          await updateSiteSetting("uk_guide_pdf_filename", nextUkPrimary.filename);
        } else {
          await updateSiteSetting("uk_guide_pdf_url", "");
          await updateSiteSetting("uk_guide_pdf_filename", "");
        }
      } else if (isAus) {
        const nextAusPrimary = updated.find(
          (r) =>
            r.pathway_id === "australia-residency" ||
            r.category === "Australia AMC" ||
            r.category === "Australian Medical",
        );
        if (nextAusPrimary) {
          nextAusPrimary.is_primary_guide = true;
          await updateSiteSetting("australia_guide_pdf_url", nextAusPrimary.file_url);
          await updateSiteSetting("australia_guide_pdf_filename", nextAusPrimary.filename);
        } else {
          await updateSiteSetting("australia_guide_pdf_url", "");
          await updateSiteSetting("australia_guide_pdf_filename", "");
        }
      } else if (isCan) {
        const nextCanPrimary = updated.find(
          (r) =>
            r.pathway_id === "canada-residency" ||
            r.category === "Canada CaRMS" ||
            r.category === "Canadian Medical",
        );
        if (nextCanPrimary) {
          nextCanPrimary.is_primary_guide = true;
          await updateSiteSetting("canada_guide_pdf_url", nextCanPrimary.file_url);
          await updateSiteSetting("canada_guide_pdf_filename", nextCanPrimary.filename);
        } else {
          await updateSiteSetting("canada_guide_pdf_url", "");
          await updateSiteSetting("canada_guide_pdf_filename", "");
        }
      } else {
        const nextPrimary = updated.find(
          (r) => r.pathway_id === "us-residency" || r.category === "U.S. Residency",
        );
        if (nextPrimary) {
          nextPrimary.is_primary_guide = true;
          await updateSiteSetting("guide_pdf_url", nextPrimary.file_url);
          await updateSiteSetting("guide_pdf_filename", nextPrimary.filename);
        } else {
          await updateSiteSetting("guide_pdf_url", "");
          await updateSiteSetting("guide_pdf_filename", "");
        }
      }
    }

    await updateSiteSetting("bms_uploaded_resources", JSON.stringify(updated));
    notifyResourcesUpdated();

    return true;
  } catch (err) {
    console.error("Error deleting resource:", err);
    return false;
  }
}

export async function setPrimaryResource(id: string): Promise<boolean> {
  try {
    if (!supabase) return false;

    const adminPasscode = getStoredAdminPasscode();
    if (adminPasscode) {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "bms_admin_set_primary_resource",
        {
          p_admin_passcode: adminPasscode,
          p_resource_id: id,
        },
      );
      if (rpcErr || (rpcData && rpcData.success === false)) {
        console.warn(
          "bms_admin_set_primary_resource failed, falling back to settings mirror:",
          rpcErr?.message || rpcData?.error,
        );
      } else {
        const synced = await getAllUploadedResources();
        await updateSiteSetting("bms_uploaded_resources", JSON.stringify(synced));
        notifyResourcesUpdated();
        return true;
      }
    }

    const existing = await getAllUploadedResources();
    const selected = existing.find((r) => r.id === id);
    const isUk = selected?.pathway_id === "uk-residency" || selected?.category === "U.K. PLAB";
    const isAus =
      selected?.pathway_id === "australia-residency" ||
      selected?.category === "Australia AMC" ||
      selected?.category === "Australian Medical";
    const isCan =
      selected?.pathway_id === "canada-residency" ||
      selected?.category === "Canada CaRMS" ||
      selected?.category === "Canadian Medical";

    existing.forEach((r) => {
      const rIsUk = r.pathway_id === "uk-residency" || r.category === "U.K. PLAB";
      const rIsAus =
        r.pathway_id === "australia-residency" ||
        r.category === "Australia AMC" ||
        r.category === "Australian Medical";
      const rIsCan =
        r.pathway_id === "canada-residency" ||
        r.category === "Canada CaRMS" ||
        r.category === "Canadian Medical";

      if (r.id === id) {
        r.is_primary_guide = true;
      } else if (
        (isUk && rIsUk) ||
        (isAus && rIsAus) ||
        (isCan && rIsCan) ||
        (!isUk && !isAus && !isCan && !rIsUk && !rIsAus && !rIsCan)
      ) {
        r.is_primary_guide = false;
      }
    });

    if (selected) {
      if (isUk) {
        await updateSiteSetting("uk_guide_pdf_url", selected.file_url);
        await updateSiteSetting("uk_guide_pdf_filename", selected.filename);
      } else if (isAus) {
        await updateSiteSetting("australia_guide_pdf_url", selected.file_url);
        await updateSiteSetting("australia_guide_pdf_filename", selected.filename);
      } else if (isCan) {
        await updateSiteSetting("canada_guide_pdf_url", selected.file_url);
        await updateSiteSetting("canada_guide_pdf_filename", selected.filename);
      } else {
        await updateSiteSetting("guide_pdf_url", selected.file_url);
        await updateSiteSetting("guide_pdf_filename", selected.filename);
      }
    }

    await updateSiteSetting("bms_uploaded_resources", JSON.stringify(existing));
    notifyResourcesUpdated();

    return true;
  } catch (err) {
    console.error("Error setting primary resource:", err);
    return false;
  }
}

export const BMS_DATABASE_SETUP_SQL = paystackMigrationSql;

export const BMS_STORAGE_FIX_SQL = `-- Run this in your Supabase SQL Editor (supabase.com/dashboard/project/owurtseimitnofbdepoq/sql/new)
-- This creates the 'pathway-guides' bucket and allows PDF guide uploads and downloads.

-- 1. Create or ensure PRIVATE bucket
insert into storage.buckets (id, name, public)
values ('pathway-guides', 'pathway-guides', false)
on conflict (id) do update set public = false;

-- 2. Drop existing conflicting public policies
drop policy if exists "Allow public downloads on pathway-guides" on storage.objects;
drop policy if exists "Allow downloads on pathway-guides" on storage.objects;
drop policy if exists "Allow uploads to pathway-guides" on storage.objects;
drop policy if exists "Allow updates on pathway-guides" on storage.objects;
drop policy if exists "Allow deletes on pathway-guides" on storage.objects;

-- 3. Create policies for secure signed downloads and uploads
create policy "Allow select on pathway-guides for signed urls"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'pathway-guides');

create policy "Allow uploads to pathway-guides"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'pathway-guides');

create policy "Allow updates on pathway-guides"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'pathway-guides')
  with check (bucket_id = 'pathway-guides');

create policy "Allow deletes on pathway-guides"
  on storage.objects for delete
  to anon, authenticated
  using (bucket_id = 'pathway-guides');`;

// ---------------------------------------------------------------------------
// 2. REFERENCE CODE GENERATOR
// ---------------------------------------------------------------------------

export function generateReferenceCode(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let randomStr = "";
  for (let i = 0; i < 4; i++) {
    randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `BMS-${randomStr}`;
}

// ---------------------------------------------------------------------------
// 3. WHATSAPP LINK GENERATION
// ---------------------------------------------------------------------------

export function cleanPhoneNumber(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

export type GhanaMobileNetwork = "MTN" | "Telecel" | "AT" | "International" | "Invalid";

export interface ParsedPhoneResult {
  valid: boolean;
  isGhana: boolean;
  e164: string;
  localFormat: string;
  displayFormat: string;
  network: GhanaMobileNetwork;
  networkLabel: string;
  error?: string | undefined;
}

const GHANA_PREFIX_MAP: Record<string, { network: "MTN" | "Telecel" | "AT"; label: string }> = {
  "024": { network: "MTN", label: "MTN MoMo" },
  "025": { network: "MTN", label: "MTN MoMo" },
  "053": { network: "MTN", label: "MTN MoMo" },
  "054": { network: "MTN", label: "MTN MoMo" },
  "055": { network: "MTN", label: "MTN MoMo" },
  "059": { network: "MTN", label: "MTN MoMo" },
  "020": { network: "Telecel", label: "Telecel Cash" },
  "050": { network: "Telecel", label: "Telecel Cash" },
  "026": { network: "AT", label: "AT Money" },
  "027": { network: "AT", label: "AT Money" },
  "056": { network: "AT", label: "AT Money" },
  "057": { network: "AT", label: "AT Money" },
};

export function parseAndValidateGhanaPhone(raw: string): ParsedPhoneResult {
  const trimmed = (raw || "").trim();
  const compact = trimmed.replace(/[\s\-().]/g, "");

  if (!compact) {
    return {
      valid: false,
      isGhana: false,
      e164: "",
      localFormat: "",
      displayFormat: "",
      network: "Invalid",
      networkLabel: "",
      error: "Please enter your mobile number.",
    };
  }

  // Non-Ghana international number (+ followed by non-233 country code)
  if (compact.startsWith("+") && !compact.startsWith("+233")) {
    const intlDigits = compact.slice(1).replace(/[^0-9]/g, "");
    if (/^\+[0-9]{10,15}$/.test(compact) && intlDigits.length >= 10 && intlDigits.length <= 15) {
      return {
        valid: true,
        isGhana: false,
        e164: `+${intlDigits}`,
        localFormat: `+${intlDigits}`,
        displayFormat: `+${intlDigits}`,
        network: "International",
        networkLabel: "International (Card)",
      };
    }
    return {
      valid: false,
      isGhana: false,
      e164: "",
      localFormat: "",
      displayFormat: "",
      network: "Invalid",
      networkLabel: "",
      error: "Enter a valid international number (e.g. +447700900123) or a 10-digit Ghana number.",
    };
  }

  // Reject stray non-digit characters (other than optional leading +)
  if (!/^\+?[0-9]+$/.test(compact)) {
    return {
      valid: false,
      isGhana: false,
      e164: "",
      localFormat: "",
      displayFormat: "",
      network: "Invalid",
      networkLabel: "",
      error: "Phone number should contain digits only.",
    };
  }

  const digits = compact.replace(/[^0-9]/g, "");
  let local = "";

  if (digits.length === 13 && digits.startsWith("2330")) {
    local = "0" + digits.slice(4);
  } else if (digits.length === 12 && digits.startsWith("233")) {
    local = "0" + digits.slice(3);
  } else if (digits.length === 10 && digits.startsWith("0")) {
    local = digits;
  } else if (digits.length === 9 && (digits.startsWith("2") || digits.startsWith("5"))) {
    local = "0" + digits;
  } else {
    return {
      valid: false,
      isGhana: false,
      e164: "",
      localFormat: "",
      displayFormat: "",
      network: "Invalid",
      networkLabel: "",
      error: "Enter a valid 10-digit Ghana mobile number (e.g. 024 123 4567).",
    };
  }

  const prefix = local.slice(0, 3);
  const carrier = GHANA_PREFIX_MAP[prefix];

  if (!carrier) {
    return {
      valid: false,
      isGhana: true,
      e164: "",
      localFormat: local,
      displayFormat: local,
      network: "Invalid",
      networkLabel: "",
      error: `Unrecognized Ghana mobile prefix (${prefix}). Use an MTN, Telecel, or AT number.`,
    };
  }

  const e164 = `+233${local.slice(1)}`;
  const displayFormat = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;

  return {
    valid: true,
    isGhana: true,
    e164,
    localFormat: local,
    displayFormat,
    network: carrier.network,
    networkLabel: carrier.label,
  };
}

export function buildWhatsAppLink(
  phoneNumber: string,
  templateMessage: string,
  params: {
    code?: string;
    email?: string;
    name?: string;
    pathway?: string;
    tier?: string;
    price?: string;
  },
): string {
  const cleanNumber = cleanPhoneNumber(phoneNumber);
  let message = templateMessage;

  if (params.code) {
    message = message.replace(/{code}/g, params.code);
  }
  if (params.email) {
    message = message.replace(/{email}/g, params.email);
  }
  if (params.name) {
    message = message.replace(/{name}/g, params.name);
  }
  if (params.pathway) {
    message = message.replace(/{pathway}/g, params.pathway);
  }
  if (params.tier) {
    message = message.replace(/{tier}/g, params.tier);
  }
  if (params.price) {
    message = message.replace(/{price}/g, params.price);
  }

  const encodedText = encodeURIComponent(message.trim());
  return `https://wa.me/${cleanNumber}?text=${encodedText}`;
}

export function buildAdminWhatsAppReplyLink(
  userPhone: string,
  userName: string,
  referenceCode: string,
  pathwayId?: string,
): string {
  const cleanNumber = cleanPhoneNumber(userPhone);
  const pathwayLabel =
    pathwayId === "all-pathways" || pathwayId === "all"
      ? "All-Access Pass (U.S., U.K., Australia & Canada Pathways)"
      : pathwayId === "uk-residency" || pathwayId === "uk-plab"
        ? "U.K. PLAB Pathway"
        : pathwayId === "australia-residency" || pathwayId === "amc"
          ? "Australian Medical Pathway"
          : pathwayId === "canada-residency" || pathwayId === "carms" || pathwayId === "canada"
            ? "Canadian Medical Pathway (CaRMS)"
            : "U.S. Residency Pathway";
  const msg = `Hello ${userName}! Your payment has been confirmed by BMS. Your access to the ${pathwayLabel} Roadmap and Downloadable Complete Guide is now APPROVED! (Reference: ${referenceCode}). You can visit the website, enter your email, and start exploring right away. Let us know if you need any guidance!`;
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(msg)}`;
}

// ---------------------------------------------------------------------------
// 4. AUTOMATED PAYSTACK CHECKOUT & SUBSCRIPTION VERIFICATION
// ---------------------------------------------------------------------------

export interface PaystackInitResponse {
  success: boolean;
  already_approved?: boolean | undefined;
  authorization_url?: string;
  access_code?: string;
  reference?: string;
  amount_ghs?: number;
  amount_minor?: number;
  currency?: string;
  subscription?: PathwaySubscription;
  error?: string;
}

export async function initializePaystackCheckout(payload: {
  fullName?: string | undefined;
  email?: string | undefined;
  phoneWhatsApp?: string | undefined;
  network?: string | undefined;
  pathwayId?: string | undefined;
  tier: "single" | "all";
  callbackUrl?: string | undefined;
}): Promise<PaystackInitResponse> {
  if (!supabase) {
    return { success: false, error: "Database connection not available." };
  }

  try {
    const callbackUrl =
      payload.callbackUrl ||
      (typeof window !== "undefined"
        ? (() => {
            const url = new URL(window.location.href);
            url.searchParams.delete("trxref");
            url.searchParams.delete("reference");
            url.searchParams.set("paystack_callback", "1");
            return url.toString();
          })()
        : undefined);

    const { data, error } = await supabase.functions.invoke("paystack-init", {
      body: {
        fullName: (payload.fullName || "").trim(),
        email: (payload.email || "").trim().toLowerCase(),
        phoneWhatsApp: (payload.phoneWhatsApp || "").trim(),
        network: (payload.network || "").trim() || undefined,
        pathwayId: payload.pathwayId || "us-residency",
        tier: payload.tier,
        callbackUrl,
      },
    });

    if (error) {
      let detail = error.message || "Could not start Paystack checkout.";
      const context = (error as { context?: Response }).context;
      if (context && typeof context.json === "function") {
        const errBody = (await context.json().catch(() => null)) as { error?: string } | null;
        if (errBody?.error) detail = errBody.error;
      }
      return { success: false, error: detail };
    }

    if (data?.already_approved && data?.subscription) {
      return data as PaystackInitResponse;
    }

    if (!data?.success || !data?.authorization_url) {
      return {
        success: false,
        error: data?.error || "Paystack did not return a checkout link. Please try again.",
      };
    }

    return data as PaystackInitResponse;
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to connect to payment service.",
    };
  }
}

export async function verifyPaystackPayment(reference: string): Promise<{
  success: boolean;
  status: "approved" | "pending" | "failed" | "not_found" | "mismatch";
  subscription?: PathwaySubscription | undefined;
  error?: string | undefined;
}> {
  const cleanRef = reference.trim();
  if (!cleanRef) {
    return { success: false, status: "not_found", error: "Missing payment reference." };
  }
  if (!supabase) {
    return { success: false, status: "failed", error: "Database connection unavailable." };
  }

  try {
    const { data, error } = await supabase.functions.invoke("paystack-verify", {
      body: {
        reference: cleanRef,
        deviceId: getOrCreateDeviceId(),
        deviceName: getDeviceFriendlyName(),
      },
    });

    if (error) {
      let detail = error.message || "Could not verify payment.";
      const context = (error as { context?: Response }).context;
      if (context && typeof context.json === "function") {
        const errBody = (await context.json().catch(() => null)) as {
          error?: string;
          status?: "pending" | "failed" | "not_found" | "mismatch";
        } | null;
        if (errBody?.error) detail = errBody.error;
        if (errBody?.status) {
          return { success: false, status: errBody.status, error: detail };
        }
      }
      return { success: false, status: "failed", error: detail };
    }

    return {
      success: Boolean(data?.success),
      status: data?.status || (data?.success ? "approved" : "failed"),
      subscription: data?.subscription as PathwaySubscription | undefined,
      error: data?.error,
    };
  } catch (err: unknown) {
    return {
      success: false,
      status: "failed",
      error: err instanceof Error ? err.message : "Payment verification failed.",
    };
  }
}

export async function submitSubscriptionRequest(payload: {
  fullName: string;
  email: string;
  phoneWhatsApp: string;
  pathwayId?: string;
}): Promise<{ success: boolean; data?: PathwaySubscription; error?: string }> {
  const initRes = await initializePaystackCheckout({
    fullName: payload.fullName,
    email: payload.email,
    phoneWhatsApp: payload.phoneWhatsApp,
    pathwayId: payload.pathwayId,
    tier:
      payload.pathwayId === "all-pathways" || payload.pathwayId === "all" ? "all" : "single",
  });
  if (!initRes.success || !initRes.subscription) {
    return { success: false, error: initRes.error || "Could not start payment checkout." };
  }
  return { success: true, data: initRes.subscription };
}

export async function verifySubscriptionStatus(
  query: string,
  customDeviceId?: string,
  customDeviceName?: string,
  targetPathwayId?: string,
): Promise<{
  status: "approved" | "pending" | "rejected" | "not_found" | "device_mismatch" | "pathway_mismatch";
  subscription?: PathwaySubscription | undefined;
  approvedSubscriptions?: PathwaySubscription[] | undefined;
  boundDeviceName?: string | undefined;
  errorMessage?: string | undefined;
}> {
  const clean = query.trim().toLowerCase();
  if (!clean)
    return { status: "not_found", errorMessage: "Please enter your email or reference code." };

  const currentDeviceId = customDeviceId || getOrCreateDeviceId();
  const currentDeviceName = customDeviceName || getDeviceFriendlyName();

  try {
    if (!supabase) return { status: "not_found", errorMessage: "Database connection unavailable." };

    const { data, error } = await supabase.rpc("bms_verify_subscription", {
      p_query: query.trim(),
      p_device_id: currentDeviceId,
      p_device_name: currentDeviceName,
      p_target_pathway_id: targetPathwayId || null,
    });

    if (error || !data) {
      console.error("Error verifying subscription via RPC:", error);
      return {
        status: "not_found",
        errorMessage: "Unable to verify subscription right now. Please try again in a moment.",
      };
    }

    const res = data as {
      found?: boolean;
      status?: "approved" | "pending" | "rejected" | "not_found" | "device_mismatch" | "pathway_mismatch";
      subscription?: PathwaySubscription;
      approved_subscriptions?: PathwaySubscription[];
      bound_device_name?: string;
      error_message?: string;
    };

    if (!res.found || res.status === "not_found") {
      return {
        status: "not_found",
        errorMessage:
          res.error_message || "No subscription record found for this email or reference code.",
      };
    }

    if (res.status === "device_mismatch") {
      return {
        status: "device_mismatch",
        boundDeviceName: res.bound_device_name || "another device",
        errorMessage:
          res.error_message ||
          `Security Protection: This subscription is already registered to ${res.bound_device_name || "another device"}. If you recently replaced your device, please contact BMS support on WhatsApp.`,
      };
    }

    if (res.status === "pathway_mismatch" && res.subscription) {
      return {
        status: "pathway_mismatch",
        subscription: res.subscription,
        errorMessage:
          res.error_message ||
          "Your active pass is for a different pathway. You can purchase single access for this pathway or unlock everything with the All-Access Pass.",
      };
    }

    if (res.status === "pending") {
      // Self-healing: if this pending row is a Paystack checkout, re-verify directly with Paystack
      if (res.subscription?.payment_provider === "paystack") {
        const refToVerify = res.subscription.paystack_reference || res.subscription.reference_code;
        if (refToVerify) {
          const paystackCheck = await verifyPaystackPayment(refToVerify);
          if (paystackCheck.success && paystackCheck.subscription) {
            return {
              status: "approved",
              subscription: paystackCheck.subscription,
            };
          }
        }
      }

      return {
        status: "pending",
        subscription: res.subscription,
        errorMessage:
          "Your payment has not been confirmed yet. If you just paid on Paystack, click verify again in a few seconds.",
      };
    }

    if (res.status === "rejected") {
      return {
        status: "rejected",
        subscription: res.subscription,
        errorMessage:
          "This subscription was revoked or rejected. Please contact BMS support on WhatsApp.",
      };
    }

    if (res.status === "approved" && res.subscription) {
      return {
        status: "approved",
        subscription: res.subscription,
        ...(Array.isArray(res.approved_subscriptions) && res.approved_subscriptions.length > 0
          ? { approvedSubscriptions: res.approved_subscriptions }
          : {}),
      };
    }

    return {
      status: "not_found",
      errorMessage: "No active subscription found for this email, phone number, or reference code.",
    };
  } catch (err) {
    console.error("Error verifying subscription:", err);
    return { status: "not_found", errorMessage: "Error checking subscription status." };
  }
}

export async function checkExistingSubscriptionByEmailOrPhone(
  email: string,
  phoneE164?: string,
  targetPathwayId?: string,
): Promise<{
  status: "approved" | "pending" | "rejected" | "not_found" | "device_mismatch" | "pathway_mismatch";
  subscription?: PathwaySubscription | undefined;
  approvedSubscriptions?: PathwaySubscription[] | undefined;
  boundDeviceName?: string | undefined;
  errorMessage?: string | undefined;
}> {
  const emailCheck = await verifySubscriptionStatus(email, undefined, undefined, targetPathwayId);

  if (emailCheck.status === "approved" || emailCheck.status === "device_mismatch") {
    return emailCheck;
  }

  const cleanPhone = (phoneE164 || "").trim();
  if (!cleanPhone) {
    return emailCheck;
  }

  const phoneCheck = await verifySubscriptionStatus(
    cleanPhone,
    undefined,
    undefined,
    targetPathwayId,
  );

  if (phoneCheck.status === "approved" || phoneCheck.status === "device_mismatch") {
    return phoneCheck;
  }

  if (phoneCheck.status === "pathway_mismatch" || phoneCheck.status === "pending") {
    return phoneCheck;
  }

  if (emailCheck.status !== "not_found") {
    return emailCheck;
  }

  return phoneCheck;
}

// ---------------------------------------------------------------------------
// 5. LOCAL SESSION STORAGE HELPERS & LIVE VALIDATION
// ---------------------------------------------------------------------------

export interface SavedSubscriptionSession {
  id?: string | undefined;
  email: string;
  reference_code: string;
  full_name: string;
  phone_whatsapp?: string | undefined;
  status: string;
  verified_at: string;
  bound_device_id?: string | null | undefined;
  pathway_id?: string | undefined;
}

/**
 * Checks whether a user's subscription pathway tier grants access to a requested target pathway.
 * An 'all-pathways' subscription grants access to everything across the platform.
 */
export function hasPathwayAccess(
  userPathwayId: string | undefined,
  targetPathwayId?: string,
): boolean {
  if (!targetPathwayId) return true;
  if (!userPathwayId) return false;

  const user = userPathwayId.toLowerCase().trim();
  const target = targetPathwayId.toLowerCase().trim();

  // All-Access Pass grants complete access to all current and future pathways
  if (
    user === "all-pathways" ||
    user === "all" ||
    user === "all_access" ||
    user === "all-access"
  ) {
    return true;
  }

  // Exact match
  if (user === target) {
    return true;
  }

  // Aliases for UK PLAB
  if (
    (user === "uk-plab" || user === "uk-residency") &&
    (target === "uk-plab" || target === "uk-residency")
  ) {
    return true;
  }

  // Aliases for US Residency
  if (
    (user === "us-residency" || user === "usmle") &&
    (target === "us-residency" || target === "usmle")
  ) {
    return true;
  }

  // Aliases for Australia
  if (
    (user === "australia-residency" ||
      user === "amc" ||
      user === "australia" ||
      user === "amc-pathway" ||
      user === "australia-pathway" ||
      user === "australian-medical") &&
    (target === "australia-residency" ||
      target === "amc" ||
      target === "australia" ||
      target === "amc-pathway" ||
      target === "australia-pathway" ||
      target === "australian-medical")
  ) {
    return true;
  }

  // Aliases for Canada
  if (
    (user === "canada-residency" ||
      user === "carms" ||
      user === "canada" ||
      user === "mccqe" ||
      user === "canada-pathway" ||
      user === "canadian-medical") &&
    (target === "canada-residency" ||
      target === "carms" ||
      target === "canada" ||
      target === "mccqe" ||
      target === "canada-pathway" ||
      target === "canadian-medical")
  ) {
    return true;
  }

  // Aliases for UK Postgraduate Studies
  if (
    (user === "uk-postgraduate" ||
      user === "postgraduate" ||
      user === "international-postgraduate" ||
      user === "uk-pg" ||
      user === "other-international") &&
    (target === "uk-postgraduate" ||
      target === "postgraduate" ||
      target === "international-postgraduate" ||
      target === "uk-pg" ||
      target === "other-international")
  ) {
    return true;
  }

  return false;
}

export function saveSubscribedSession(sub: PathwaySubscription): void {
  if (typeof window === "undefined") return;
  const payload: SavedSubscriptionSession = {
    id: sub.id,
    email: sub.email,
    reference_code: sub.reference_code,
    full_name: sub.full_name,
    phone_whatsapp: sub.phone_whatsapp || undefined,
    status: sub.status,
    verified_at: new Date().toISOString(),
    bound_device_id: sub.bound_device_id,
    pathway_id: sub.pathway_id,
  };

  // Always keep legacy key for backwards compatibility
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
  if (sub.status === "approved") {
    localStorage.setItem("bms_usmle_subscribed", "true");
  } else {
    localStorage.removeItem("bms_usmle_subscribed");
  }

  // Also store in multi-pathway sessions map to avoid cross-pathway tab-switching collisions
  try {
    const rawMulti = localStorage.getItem(MULTI_STORAGE_KEY);
    const multi: Record<string, SavedSubscriptionSession> = rawMulti ? JSON.parse(rawMulti) : {};
    if (sub.status === "approved") {
      multi[sub.pathway_id] = payload;
      const isAll =
        sub.pathway_id === "all-pathways" ||
        sub.pathway_id === "all" ||
        sub.pathway_id === "all_access" ||
        sub.pathway_id === "all-access";
      if (isAll) {
        localStorage.setItem(ALL_ACCESS_STORAGE_KEY, JSON.stringify(payload));
      }
    } else {
      delete multi[sub.pathway_id];
    }
    localStorage.setItem(MULTI_STORAGE_KEY, JSON.stringify(multi));
  } catch {
    // ignore
  }
}

export function saveAllSubscribedSessions(subs: PathwaySubscription[]): void {
  if (typeof window === "undefined") return;
  for (const sub of subs) {
    if (sub && sub.status === "approved") {
      saveSubscribedSession(sub);
    }
  }
}

export function getAllSavedSubscriptionSessions(): SavedSubscriptionSession[] {
  if (typeof window === "undefined") return [];
  const byPathway = new Map<string, SavedSubscriptionSession>();

  const register = (s: SavedSubscriptionSession | null | undefined) => {
    if (!s || s.status !== "approved") return;
    const key = (s.pathway_id || "").toLowerCase().trim() || "unknown";
    if (!byPathway.has(key)) {
      byPathway.set(key, s);
    }
  };

  try {
    const allAccessRaw = localStorage.getItem(ALL_ACCESS_STORAGE_KEY);
    if (allAccessRaw) {
      register(JSON.parse(allAccessRaw) as SavedSubscriptionSession);
    }
    const rawMulti = localStorage.getItem(MULTI_STORAGE_KEY);
    if (rawMulti) {
      const multi = JSON.parse(rawMulti) as Record<string, SavedSubscriptionSession>;
      if (multi && typeof multi === "object") {
        Object.values(multi).forEach(register);
      }
    }
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      register(JSON.parse(stored) as SavedSubscriptionSession);
    }
  } catch {
    // ignore storage errors
  }

  return Array.from(byPathway.values()).sort((a, b) => {
    const aAll = hasPathwayAccess(a.pathway_id, "all-pathways") || a.pathway_id === "all-pathways" ? 0 : 1;
    const bAll = hasPathwayAccess(b.pathway_id, "all-pathways") || b.pathway_id === "all-pathways" ? 0 : 1;
    return aAll - bAll;
  });
}

export function hasAnySavedPathwayAccess(
  sessions: SavedSubscriptionSession[],
  targetPathwayId?: string,
): boolean {
  return sessions.some(
    (s) => s.status === "approved" && hasPathwayAccess(s.pathway_id, targetPathwayId),
  );
}

export function getSavedSubscriptionSession(
  targetPathwayId?: string,
): SavedSubscriptionSession | null {
  if (typeof window === "undefined") return null;

  try {
    // 1. Check if user holds an active All-Access Pass
    const allAccessRaw = localStorage.getItem(ALL_ACCESS_STORAGE_KEY);
    if (allAccessRaw) {
      const parsed = JSON.parse(allAccessRaw) as SavedSubscriptionSession;
      if (parsed && parsed.status === "approved") {
        return parsed;
      }
    }

    // 2. Check multi-pathway storage map
    const rawMulti = localStorage.getItem(MULTI_STORAGE_KEY);
    if (rawMulti) {
      const multi = JSON.parse(rawMulti) as Record<string, SavedSubscriptionSession>;
      if (multi && typeof multi === "object") {
        if (targetPathwayId) {
          for (const key of Object.keys(multi)) {
            const s = multi[key];
            if (s && s.status === "approved" && hasPathwayAccess(s.pathway_id, targetPathwayId)) {
              return s;
            }
          }
        } else {
          const approved = Object.values(multi).find((s) => s && s.status === "approved");
          if (approved) return approved;
        }
      }
    }

    // 3. Fallback to primary / legacy storage key
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as SavedSubscriptionSession;
      if (parsed && parsed.status === "approved") {
        if (!targetPathwayId || hasPathwayAccess(parsed.pathway_id, targetPathwayId)) {
          return parsed;
        }
      }
    }
  } catch {
    // fallback
  }

  return null;
}

export function clearSubscriptionSession(targetPathwayId?: string): void {
  if (typeof window === "undefined") return;
  invalidateSubscriptionValidationCache();
  if (!targetPathwayId) {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    localStorage.removeItem("bms_usmle_subscribed");
    localStorage.removeItem(MULTI_STORAGE_KEY);
    localStorage.removeItem(ALL_ACCESS_STORAGE_KEY);
    return;
  }

  try {
    const rawMulti = localStorage.getItem(MULTI_STORAGE_KEY);
    if (rawMulti) {
      const multi = JSON.parse(rawMulti) as Record<string, SavedSubscriptionSession>;
      delete multi[targetPathwayId];
      localStorage.setItem(MULTI_STORAGE_KEY, JSON.stringify(multi));
    }
  } catch {}

  const current = getSavedSubscriptionSession();
  if (current?.pathway_id === targetPathwayId) {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    localStorage.removeItem("bms_usmle_subscribed");
  }
}

export interface ActiveSubscriptionValidationResult {
  isValid: boolean;
  status: "approved" | "pending" | "rejected" | "not_found" | "device_mismatch" | "pathway_mismatch";
  subscription?: PathwaySubscription | undefined;
  approvedSubscriptions?: PathwaySubscription[] | undefined;
  reason?: string | undefined;
}

const VALIDATION_DEDUPE_TTL_MS = 15_000;
const validationCache = new Map<
  string,
  { result: ActiveSubscriptionValidationResult; expiresAt: number }
>();
const validationInFlight = new Map<string, Promise<ActiveSubscriptionValidationResult>>();

export function invalidateSubscriptionValidationCache(): void {
  validationCache.clear();
  validationInFlight.clear();
}

export async function validateActiveSubscription(
  targetPathwayId?: string,
): Promise<ActiveSubscriptionValidationResult> {
  if (typeof window === "undefined") {
    return { isValid: false, status: "not_found", reason: "SSR context" };
  }

  const exactSession = getSavedSubscriptionSession(targetPathwayId);
  const session = exactSession ?? (targetPathwayId ? getSavedSubscriptionSession() : null);
  if (!session) {
    return { isValid: false, status: "not_found", reason: "No active subscription session" };
  }

  const lookupQuery = (
    session.email ||
    session.phone_whatsapp ||
    (session.reference_code && session.reference_code !== "PREVIOUS" ? session.reference_code : "")
  ).trim();

  if (!lookupQuery) {
    clearSubscriptionSession(targetPathwayId);
    return { isValid: false, status: "not_found", reason: "Invalid session record" };
  }

  const cacheKey = `${lookupQuery.toLowerCase()}::${(targetPathwayId || "__any__").toLowerCase().trim()}`;
  const cached = validationCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.result;
  }

  const inFlight = validationInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const runValidation = async (): Promise<ActiveSubscriptionValidationResult> => {
    try {
      if (!supabase) {
        if (session.status === "approved" && hasPathwayAccess(session.pathway_id, targetPathwayId)) {
          return {
            isValid: true,
            status: "approved",
            subscription: session as unknown as PathwaySubscription,
          };
        }
        return { isValid: false, status: "not_found", reason: "Database client unavailable" };
      }

      const { data, error } = await supabase.rpc("bms_verify_subscription", {
        p_query: lookupQuery,
        p_device_id: getOrCreateDeviceId(),
        p_device_name: getDeviceFriendlyName(),
        p_target_pathway_id: targetPathwayId || null,
      });

      // Preserve active session on transient network error
      if (error || !data) {
        console.warn("Network issue during subscription revalidation:", error?.message);
        if (session.status === "approved" && hasPathwayAccess(session.pathway_id, targetPathwayId)) {
          return {
            isValid: true,
            status: "approved",
            subscription: session as unknown as PathwaySubscription,
          };
        }
        return {
          isValid: false,
          status: "not_found",
          reason: "Network error during subscription check",
        };
      }

      const res = data as {
        found?: boolean;
        status?:
          | "approved"
          | "pending"
          | "rejected"
          | "not_found"
          | "device_mismatch"
          | "pathway_mismatch";
        subscription?: PathwaySubscription;
        approved_subscriptions?: PathwaySubscription[];
        bound_device_name?: string;
        error_message?: string;
      };

      if (!res.found || res.status === "not_found") {
        clearSubscriptionSession(exactSession ? targetPathwayId : undefined);
        return {
          isValid: false,
          status: "not_found",
          reason: res.error_message || "Subscription record has been deleted or not found.",
        };
      }

      if (res.status === "device_mismatch") {
        clearSubscriptionSession(targetPathwayId);
        return {
          isValid: false,
          status: "device_mismatch",
          reason:
            res.error_message ||
            `This subscription is registered to another device (${res.bound_device_name || "another device"}).`,
        };
      }

      if (res.status === "pathway_mismatch") {
        return {
          isValid: false,
          status: "pathway_mismatch",
          subscription: res.subscription,
          reason:
            res.error_message ||
            "Your active subscription is for a different pathway. Upgrade to the All-Access Pass or purchase this pathway.",
        };
      }

      if (res.status !== "approved" || !res.subscription) {
        if (res.status === "rejected") {
          clearSubscriptionSession(targetPathwayId);
        }
        return {
          isValid: false,
          status: (res.status as "pending" | "rejected") || "not_found",
          subscription: res.subscription,
          reason: `Subscription is marked as ${res.status || "not approved"}.`,
        };
      }

      if (Array.isArray(res.approved_subscriptions) && res.approved_subscriptions.length > 0) {
        saveAllSubscribedSessions(res.approved_subscriptions);
      }
      saveSubscribedSession(res.subscription);
      const validResult: ActiveSubscriptionValidationResult = {
        isValid: true,
        status: "approved",
        subscription: res.subscription,
        ...(Array.isArray(res.approved_subscriptions) && res.approved_subscriptions.length > 0
          ? { approvedSubscriptions: res.approved_subscriptions }
          : {}),
      };
      validationCache.set(cacheKey, {
        result: validResult,
        expiresAt: Date.now() + VALIDATION_DEDUPE_TTL_MS,
      });
      return validResult;
    } catch (err) {
      console.warn("Exception validating subscription against Supabase:", err);
      if (session.status === "approved" && hasPathwayAccess(session.pathway_id, targetPathwayId)) {
        return {
          isValid: true,
          status: "approved",
          subscription: session as unknown as PathwaySubscription,
        };
      }
      return { isValid: false, status: "not_found", reason: "Validation error" };
    }
  };

  const promise = runValidation().finally(() => {
    validationInFlight.delete(cacheKey);
  });
  validationInFlight.set(cacheKey, promise);
  return promise;
}

export async function validateAllSavedSubscriptions(): Promise<SavedSubscriptionSession[]> {
  if (typeof window === "undefined") return [];

  const saved = getAllSavedSubscriptionSessions();
  if (saved.length === 0) return [];

  // Deduplicate by unique identity so most users trigger only 1 RPC call
  const primaryByIdentity = new Map<string, SavedSubscriptionSession>();
  for (const s of saved) {
    const identity = (
      s.email ||
      s.phone_whatsapp ||
      (s.reference_code && s.reference_code !== "PREVIOUS" ? s.reference_code : "")
    )
      .toLowerCase()
      .trim();
    if (!identity) {
      clearSubscriptionSession(s.pathway_id);
      continue;
    }
    if (!primaryByIdentity.has(identity)) {
      primaryByIdentity.set(identity, s);
    }
  }

  const verifiedPathways = new Set<string>();
  const checkedIdentities = Array.from(primaryByIdentity.entries());

  for (let i = 0; i < checkedIdentities.length; i++) {
    const entry = checkedIdentities[i];
    if (!entry) continue;
    const [identity, session] = entry;
    if (i === 0) {
      const res = await validateActiveSubscription();
      if (res.isValid) {
        const list =
          res.approvedSubscriptions && res.approvedSubscriptions.length > 0
            ? res.approvedSubscriptions
            : res.subscription
              ? [res.subscription]
              : [];
        list.forEach((sub) => verifiedPathways.add((sub.pathway_id || "").toLowerCase().trim()));
      } else if (res.status === "not_found" || res.status === "rejected" || res.status === "device_mismatch") {
        // Clear any sessions tied to this invalid identity
        saved
          .filter(
            (s) =>
              (s.email || s.phone_whatsapp || s.reference_code || "").toLowerCase().trim() ===
              identity,
          )
          .forEach((s) => clearSubscriptionSession(s.pathway_id));
      }
    } else {
      const res = await verifySubscriptionStatus(identity);
      if (res.status === "approved" && res.subscription) {
        const list =
          res.approvedSubscriptions && res.approvedSubscriptions.length > 0
            ? res.approvedSubscriptions
            : [res.subscription];
        saveAllSubscribedSessions(list);
        list.forEach((sub) => verifiedPathways.add((sub.pathway_id || "").toLowerCase().trim()));
      } else if (res.status === "not_found" || res.status === "rejected" || res.status === "device_mismatch") {
        clearSubscriptionSession(session.pathway_id);
      }
    }
  }

  // Remove any stale locally cached pathway that is no longer approved on the server
  if (verifiedPathways.size > 0) {
    for (const s of getAllSavedSubscriptionSessions()) {
      const key = (s.pathway_id || "").toLowerCase().trim();
      if (key && !verifiedPathways.has(key)) {
        clearSubscriptionSession(s.pathway_id);
      }
    }
  }

  return getAllSavedSubscriptionSessions();
}

export const resourcesQueryOptions = queryOptions({
  queryKey: RESOURCES_QUERY_KEY,
  queryFn: getAllUploadedResources,
  staleTime: 5 * 60 * 1000,
  gcTime: 30 * 60 * 1000,
});

export const siteSettingsQueryOptions = queryOptions({
  queryKey: SITE_SETTINGS_QUERY_KEY,
  queryFn: getSiteSettings,
  staleTime: 5 * 60 * 1000,
  gcTime: 30 * 60 * 1000,
});


// ---------------------------------------------------------------------------
// 6. ADMIN OPERATIONS (All require verified admin passcode via RPC)
// ---------------------------------------------------------------------------

export async function getAllSubscriptions(adminPasscode?: string): Promise<PathwaySubscription[]> {
  try {
    if (!supabase) return [];
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return [];

    const { data, error } = await supabase.rpc("bms_admin_list_subscriptions", {
      p_admin_passcode: passcode,
    });

    if (error || !data?.success) {
      console.error("Error getting subscriptions:", error?.message || data?.error);
      return [];
    }

    return (Array.isArray(data.data) ? data.data : []) as PathwaySubscription[];
  } catch (err) {
    console.error("Exception getting subscriptions:", err);
    return [];
  }
}

export async function updateSubscriptionStatus(
  id: string,
  status: "approved" | "pending" | "rejected",
  notes?: string | null,
  adminPasscode?: string,
): Promise<boolean> {
  try {
    if (!supabase) return false;
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return false;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "bms_admin_update_subscription",
      {
        p_admin_passcode: passcode,
        p_subscription_id: id,
        p_status: status,
        p_notes: notes ?? null,
      },
    );

    if (rpcError || !rpcData?.success) {
      console.error("Error updating status:", rpcError?.message || rpcData?.error);
      return false;
    }

    return true;
  } catch (err) {
    console.error("Exception updating status:", err);
    return false;
  }
}

export async function deleteSubscription(id: string, adminPasscode?: string): Promise<boolean> {
  try {
    if (!supabase) return false;
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return false;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "bms_admin_delete_subscription",
      {
        p_admin_passcode: passcode,
        p_subscription_id: id,
      },
    );

    if (rpcError || !rpcData?.success) {
      console.error("Error deleting subscription:", rpcError?.message || rpcData?.error);
      return false;
    }

    return true;
  } catch (err) {
    console.error("Exception deleting subscription:", err);
    return false;
  }
}

export async function resetSubscriptionDevice(
  subId: string,
  adminPasscode?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database not connected" };
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return { success: false, error: "Admin session expired. Please sign in again." };

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "bms_admin_update_subscription",
      {
        p_admin_passcode: passcode,
        p_subscription_id: subId,
        p_reset_device: true,
      },
    );

    if (rpcError || !rpcData?.success) {
      return {
        success: false,
        error: rpcError?.message || rpcData?.error || "Failed to reset device",
      };
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to reset device";
    return { success: false, error: msg };
  }
}

export async function unbindAllSubscriptionDevices(adminPasscode?: string): Promise<{
  success: boolean;
  count?: number;
  error?: string;
}> {
  try {
    if (!supabase) return { success: false, error: "Database not connected" };
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return { success: false, error: "Admin session expired. Please sign in again." };

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "bms_admin_unbind_all_devices",
      {
        p_admin_passcode: passcode,
      },
    );

    if (rpcError || !rpcData?.success) {
      return {
        success: false,
        error: rpcError?.message || rpcData?.error || "Failed to unbind devices",
      };
    }

    return { success: true, count: Number(rpcData.count || 0) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to unbind all devices";
    return { success: false, error: msg };
  }
}

export async function grantManualSubscription(
  payload: {
    phone: string;
    pathwayId: string;
    fullName?: string | undefined;
    email?: string | undefined;
    amountPaid?: string | undefined;
    notes?: string | undefined;
  },
  adminPasscode?: string,
): Promise<{
  success: boolean;
  subscription?: PathwaySubscription | undefined;
  error?: string | undefined;
}> {
  try {
    if (!supabase) return { success: false, error: "Database not connected" };
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return { success: false, error: "Admin session expired. Please sign in again." };

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "bms_admin_grant_subscription",
      {
        p_admin_passcode: passcode,
        p_phone: payload.phone.trim(),
        p_pathway_id: payload.pathwayId || "all-pathways",
        p_full_name: payload.fullName?.trim() || null,
        p_email: payload.email?.trim().toLowerCase() || null,
        p_amount_paid: payload.amountPaid?.trim() || "Manual / Comped",
        p_notes: payload.notes?.trim() || null,
      },
    );

    if (rpcError || !rpcData?.success) {
      return {
        success: false,
        error: rpcError?.message || rpcData?.error || "Failed to grant subscription access",
      };
    }

    return {
      success: true,
      subscription: rpcData.subscription as PathwaySubscription,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to grant subscription access";
    return { success: false, error: msg };
  }
}

// ---------------------------------------------------------------------------
// 7. ADMIN RESOURCE EDIT & LEADS HELPERS
// ---------------------------------------------------------------------------

export interface NewsletterLead {
  id: string;
  created_at: string;
  email: string;
}

export interface ContactMessageLead {
  id: string;
  created_at: string;
  full_name: string;
  email: string;
  inquiry_type: string;
  message: string;
}

export interface JoinSubmissionLead {
  id: string;
  created_at: string;
  role_type: string;
  full_name: string;
  email: string;
  organization: string;
  level_or_expertise: string;
  location: string;
  primary_interest: string;
  achieve_goals: string;
  agreed_to_contact?: boolean | null | undefined;
}

export interface SiteFeedbackLead {
  id: string;
  created_at: string;
  rating: number;
  feedback: string;
  name: string;
  email: string;
}

export type AdminLeadTable =
  | "newsletter_subscribers"
  | "contact_messages"
  | "join_submissions"
  | "site_feedback";

export interface AdminLeadsBundle {
  newsletter: NewsletterLead[];
  contacts: ContactMessageLead[];
  joins: JoinSubmissionLead[];
  feedback: SiteFeedbackLead[];
}

export async function updateUploadedResource(
  item: BmsResourceItem,
): Promise<{ success: boolean; item?: BmsResourceItem; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database not connected" };

    const adminPasscode = getStoredAdminPasscode();
    if (!adminPasscode) {
      return { success: false, error: "Admin session expired. Please sign in again." };
    }

    const { data: rpcData, error: rpcErr } = await supabase.rpc("bms_admin_upsert_resource", {
      p_admin_passcode: adminPasscode,
      p_resource: item,
    });

    if (rpcErr || (rpcData && rpcData.success === false)) {
      return {
        success: false,
        error: rpcErr?.message || rpcData?.error || "Failed to update resource.",
      };
    }

    const existing = await getAllUploadedResources();
    const hasMatch = existing.some((r) => r.id === item.id);
    const updatedList = hasMatch
      ? existing.map((r) => (r.id === item.id ? item : r))
      : [item, ...existing];

    await updateSiteSetting("bms_uploaded_resources", JSON.stringify(updatedList));
    notifyResourcesUpdated();

    return { success: true, item };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update resource";
    return { success: false, error: msg };
  }
}

export async function getAllAdminLeads(adminPasscode?: string): Promise<AdminLeadsBundle> {
  const empty: AdminLeadsBundle = {
    newsletter: [],
    contacts: [],
    joins: [],
    feedback: [],
  };

  try {
    if (!supabase) return empty;
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return empty;

    const { data, error } = await supabase.rpc("bms_admin_list_leads", {
      p_admin_passcode: passcode,
    });

    if (error || !data?.success) {
      console.error("Error getting leads:", error?.message || data?.error);
      return empty;
    }

    return {
      newsletter: (Array.isArray(data.newsletter) ? data.newsletter : []) as NewsletterLead[],
      contacts: (Array.isArray(data.contacts) ? data.contacts : []) as ContactMessageLead[],
      joins: (Array.isArray(data.joins) ? data.joins : []) as JoinSubmissionLead[],
      feedback: (Array.isArray(data.feedback) ? data.feedback : []) as SiteFeedbackLead[],
    };
  } catch (err) {
    console.error("Exception fetching leads:", err);
    return empty;
  }
}

export async function deleteAdminLead(
  table: AdminLeadTable,
  id: string,
  adminPasscode?: string,
): Promise<boolean> {
  try {
    if (!supabase) return false;
    const passcode = (adminPasscode || getStoredAdminPasscode()).trim();
    if (!passcode) return false;

    const { data, error } = await supabase.rpc("bms_admin_delete_lead", {
      p_admin_passcode: passcode,
      p_table: table,
      p_id: id,
    });

    if (error || !data?.success) {
      console.error("Error deleting lead:", error?.message || data?.error);
      return false;
    }

    return true;
  } catch (err) {
    console.error("Exception deleting lead:", err);
    return false;
  }
}
