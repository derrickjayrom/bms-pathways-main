import { supabase } from "@/utils/supabase";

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
    "Hello BMS! I would like to activate my subscription for the {pathway} Roadmap & Complete Guide. My reference code is: {code} and email: {email}.",
  subscription_price: "$25 / GHS 350",
  all_access_price: "$40 / GHS 550",
  admin_passcode: "bms-admin-2025",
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

/**
 * Returns the bundled local public fallback path for a roadmap guide PDF
 * in case Supabase private storage is unreachable or encounters an error.
 */
export function getLocalGuideFallback(filename?: string, pathwayId?: string): string | null {
  const f = (filename || "").toLowerCase();
  const p = (pathwayId || "").toLowerCase();

  if (p.includes("obgyn") || f.includes("obgyn") || p.includes("ghana") || f.includes("ghana")) {
    return "/BMS-Ghana-OBGYN-Residency-Pathway-Guide.pdf";
  }
  if (p.includes("postgrad") || f.includes("postgrad") || p.includes("uk-pg") || p.includes("pg")) {
    return "/BMS-UK-Postgraduate-Pathway-Guide.pdf";
  }
  if (p.includes("canada") || f.includes("canada") || f.includes("carms") || f.includes("mccqe")) {
    return "/BMS-Canada-Residency-Pathway-Guide.pdf";
  }
  if (p.includes("uk") || p.includes("plab") || f.includes("plab") || f.includes("uk")) {
    return "/BMS-UK-Postgraduate-Pathway-Guide.pdf";
  }
  if (p.includes("australia") || p.includes("amc") || f.includes("amc") || f.includes("australia")) {
    return "/BMS-Australia-AMC-Pathway-Guide.pdf";
  }
  if (p.includes("us") || p.includes("usmle") || f.includes("usmle") || f.includes("us-")) {
    return "/BMS-US-Residency-Pathway-Guide.pdf";
  }
  return null;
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
    if (url.startsWith("guides/")) return url;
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

  if (rawUrl.startsWith("/")) {
    return { success: true, downloadUrl: rawUrl };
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

  // Fallback to provided URL if signed URL creation is unavailable
  return { success: true, downloadUrl: rawUrl };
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
  const localFallback = getLocalGuideFallback(filename, targetPathwayId);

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

  // 2. If storage URL failed, fallback to local bundled guide asset
  if (localFallback) {
    console.info(`Remote storage guide download failed; trying bundled asset: ${localFallback}`);
    const localOk = await tryFetchAndDownload(localFallback);
    if (localOk) return true;
  }

  // 3. Do not trigger anchor download on raw Supabase public URL if bucket is private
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
      data.forEach((row: { key: string; value: string }) => {
        if (row.key in settings) {
          (settings as unknown as Record<string, string>)[row.key] = row.value;
        }
      });
    }

    // Sanitize any accidentally pasted Supabase dashboard URLs
    if (settings.uk_guide_pdf_url && settings.uk_guide_pdf_url.includes("supabase.com/dashboard")) {
      settings.uk_guide_pdf_url = DEFAULT_SETTINGS.uk_guide_pdf_url;
    }
    if (settings.guide_pdf_url && settings.guide_pdf_url.includes("supabase.com/dashboard")) {
      settings.guide_pdf_url = DEFAULT_SETTINGS.guide_pdf_url;
    }
  } catch (err) {
    console.warn("Error fetching bms_settings:", err);
  }

  return settings;
}

export async function updateSiteSetting(
  key: keyof BmsSiteSettings | string,
  value: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!supabase) return { success: false, error: "Database client is not initialized" };

    const { error } = await supabase.from("bms_settings").upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error(`Error updating setting ${key}:`, error);
      return { success: false, error: error.message };
    }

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

    const { error: subsErr } = await supabase.from("pathway_subscriptions").select("id").limit(1);
    if (subsErr && (subsErr.code === "PGRST205" || subsErr.message.includes("schema cache"))) {
      missing.push("pathway_subscriptions");
    }

    return {
      tablesExist: missing.length === 0,
      missingTables: missing,
      error: settingsErr?.message || subsErr?.message,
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

    // 1. Try reading from bms_resources table if available
    try {
      const { data: tableData, error: tableErr } = await supabase
        .from("bms_resources")
        .select("*")
        .order("created_at", { ascending: false });

      if (!tableErr && Array.isArray(tableData) && tableData.length > 0) {
        return (tableData as BmsResourceItem[]).map(normalizeResourceCategory);
      }
    } catch {
      // Table may not exist yet, continue to settings fallback
    }

    // 2. Read from bms_settings (key: bms_uploaded_resources)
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

    // Try saving to bms_resources table if available
    try {
      await supabase.from("bms_resources").upsert({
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
        pathway_id: newItem.pathway_id || "us-residency",
        created_at: newItem.created_at,
      });
    } catch {
      // Ignore if table not created
    }

    // Always persist to bms_settings as JSON array
    const { error } = await supabase.from("bms_settings").upsert({
      key: "bms_uploaded_resources",
      value: JSON.stringify(updatedList),
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error("Error saving resource to settings:", error);
      return { success: false, error: error.message };
    }

    return { success: true, item: newItem };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save resource";
    return { success: false, error: msg };
  }
}

export async function deleteUploadedResource(id: string): Promise<boolean> {
  try {
    if (!supabase) return false;

    try {
      await supabase.from("bms_resources").delete().eq("id", id);
    } catch {
      // Ignore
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

    await supabase.from("bms_settings").upsert({
      key: "bms_uploaded_resources",
      value: JSON.stringify(updated),
      updated_at: new Date().toISOString(),
    });

    return true;
  } catch (err) {
    console.error("Error deleting resource:", err);
    return false;
  }
}

export async function setPrimaryResource(id: string): Promise<boolean> {
  try {
    if (!supabase) return false;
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

    await supabase.from("bms_settings").upsert({
      key: "bms_uploaded_resources",
      value: JSON.stringify(existing),
      updated_at: new Date().toISOString(),
    });

    return true;
  } catch (err) {
    console.error("Error setting primary resource:", err);
    return false;
  }
}

export const BMS_DATABASE_SETUP_SQL = `-- Run this in your Supabase SQL Editor (supabase.com/dashboard -> SQL Editor)

-- 1. Create pathway_subscriptions table with Anti-Sharing Device Security
create table if not exists public.pathway_subscriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  reference_code text unique not null,
  full_name text not null,
  email text not null,
  phone_whatsapp text not null,
  pathway_id text default 'us-residency' not null,
  status text default 'pending' not null,
  amount_paid text default '',
  approved_at timestamptz,
  notes text,
  bound_device_id text,
  last_device_name text,
  last_accessed_at timestamptz,
  device_reset_count integer default 0
);

-- Ensure security columns exist if table was already created earlier
alter table public.pathway_subscriptions
  add column if not exists bound_device_id text,
  add column if not exists last_device_name text,
  add column if not exists last_accessed_at timestamptz,
  add column if not exists device_reset_count integer default 0;

-- 2. Create bms_settings table for WhatsApp, pricing & admin PIN
create table if not exists public.bms_settings (
  key text primary key,
  value text not null,
  description text,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

-- 3. Seed default settings
insert into public.bms_settings (key, value, description)
values
  ('whatsapp_number', '+233240000000', 'Admin WhatsApp contact number with country code'),
  ('whatsapp_default_message', 'Hello BMS! I would like to activate my subscription for the U.S. Residency Pathway Roadmap & Complete Guide. My reference code is: {code} and email: {email}.', 'Template message opened when user clicks Chat on WhatsApp'),
  ('subscription_price', '$25 / GHS 350', 'Display price for single pathway roadmap & guide access'),
  ('all_access_price', '$40 / GHS 550', 'Display price for All-Access Pass (U.S., U.K., Australia & Canada)'),
  ('admin_passcode', 'bms-admin-2025', 'Passcode to access the /admin/subscriptions dashboard'),
  ('guide_pdf_url', '', 'Direct URL to download complete guide PDF'),
  ('guide_pdf_filename', '', 'Display filename of the uploaded guide PDF'),
  ('uk_guide_pdf_url', '', 'Direct URL to download U.K. PLAB complete guide PDF'),
  ('uk_guide_pdf_filename', '', 'Display filename of the uploaded U.K. PLAB guide PDF'),
  ('australia_guide_pdf_url', '', 'Direct URL to download Australian Medical complete guide PDF'),
  ('australia_guide_pdf_filename', '', 'Display filename of the uploaded Australian Medical guide PDF'),
  ('canada_guide_pdf_url', '', 'Direct URL to download Canada CaRMS complete guide PDF'),
  ('canada_guide_pdf_filename', '', 'Display filename of the uploaded Canada CaRMS guide PDF')
on conflict (key) do nothing;

-- 4. Create Indexes
create index if not exists idx_pathway_subs_email on public.pathway_subscriptions(lower(email));
create index if not exists idx_pathway_subs_status on public.pathway_subscriptions(status);
create index if not exists idx_pathway_subs_ref on public.pathway_subscriptions(reference_code);
create index if not exists idx_pathway_subs_device on public.pathway_subscriptions(bound_device_id);

-- 5. Enable Row Level Security & Access Policies
alter table public.pathway_subscriptions enable row level security;
alter table public.bms_settings enable row level security;

-- Public can submit subscription requests
drop policy if exists "Allow public insert on pathway_subscriptions" on public.pathway_subscriptions;
create policy "Allow public insert on pathway_subscriptions" on public.pathway_subscriptions for insert to anon, authenticated with check (true);

-- Public can read to verify reference code, status, and device binding
drop policy if exists "Allow public read on pathway_subscriptions" on public.pathway_subscriptions;
create policy "Allow public read on pathway_subscriptions" on public.pathway_subscriptions for select to anon, authenticated using (true);

-- Device binding updates: allow client to register device_id and last access time
drop policy if exists "Allow update on pathway_subscriptions" on public.pathway_subscriptions;
create policy "Allow update on pathway_subscriptions" on public.pathway_subscriptions for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow delete on pathway_subscriptions" on public.pathway_subscriptions;
create policy "Allow delete on pathway_subscriptions" on public.pathway_subscriptions for delete to anon, authenticated using (true);

drop policy if exists "Allow public read on bms_settings" on public.bms_settings;
create policy "Allow public read on bms_settings" on public.bms_settings for select to anon, authenticated using (true);

drop policy if exists "Allow update on bms_settings" on public.bms_settings;
create policy "Allow update on bms_settings" on public.bms_settings for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow insert on bms_settings" on public.bms_settings;
create policy "Allow insert on bms_settings" on public.bms_settings for insert to anon, authenticated with check (true);

-- 6. Storage bucket for PDF guide upload & downloads (Private with Signed URLs)
insert into storage.buckets (id, name, public)
values ('pathway-guides', 'pathway-guides', false)
on conflict (id) do update set public = false;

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
  using (bucket_id = 'pathway-guides');

-- 7. Secure Admin RPC Functions (Verifies admin passcode before changing sensitive data)
create or replace function public.bms_admin_update_subscription(
  p_admin_passcode text,
  p_subscription_id uuid,
  p_status text default null,
  p_notes text default null,
  p_reset_device boolean default false
) returns jsonb
language plpgsql
security definer
as $$
declare
  v_actual_passcode text;
begin
  select value into v_actual_passcode from public.bms_settings where key = 'admin_passcode';
  if v_actual_passcode is not null and p_admin_passcode != v_actual_passcode then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  update public.pathway_subscriptions
  set
    status = coalesce(p_status, status),
    notes = coalesce(p_notes, notes),
    approved_at = case when p_status = 'approved' then now() when p_status is not null and p_status != 'approved' then null else approved_at end,
    bound_device_id = case when p_reset_device then null else bound_device_id end,
    last_device_name = case when p_reset_device then null else last_device_name end,
    device_reset_count = case when p_reset_device then coalesce(device_reset_count, 0) + 1 else device_reset_count end
  where id = p_subscription_id;

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.bms_admin_delete_subscription(
  p_admin_passcode text,
  p_subscription_id uuid
) returns jsonb
language plpgsql
security definer
as $$
declare
  v_actual_passcode text;
begin
  select value into v_actual_passcode from public.bms_settings where key = 'admin_passcode';
  if v_actual_passcode is not null and p_admin_passcode != v_actual_passcode then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  delete from public.pathway_subscriptions where id = p_subscription_id;
  return jsonb_build_object('success', true);
end;
$$;

-- 8. Realtime live sync for immediate access activation / revocation
do $$
begin
  alter publication supabase_realtime add table public.pathway_subscriptions;
exception when others then
  null;
end $$;`;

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
// 4. SUBSCRIPTION USER FLOW
// ---------------------------------------------------------------------------

export async function submitSubscriptionRequest(payload: {
  fullName: string;
  email: string;
  phoneWhatsApp: string;
  pathwayId?: string;
}): Promise<{ success: boolean; data?: PathwaySubscription; error?: string }> {
  const refCode = generateReferenceCode();
  const normalizedEmail = payload.email.trim().toLowerCase();

  const record = {
    reference_code: refCode,
    full_name: payload.fullName.trim(),
    email: normalizedEmail,
    phone_whatsapp: payload.phoneWhatsApp.trim(),
    pathway_id: payload.pathwayId || "us-residency",
    status: "pending" as const,
    created_at: new Date().toISOString(),
  };

  try {
    if (!supabase) {
      return { success: false, error: "Database connection not available" };
    }

    const { data, error } = await supabase
      .from("pathway_subscriptions")
      .insert(record)
      .select()
      .single();

    if (error) {
      console.error("Error creating subscription record:", error);
      return { success: false, error: error.message };
    }

    return { success: true, data: data as PathwaySubscription };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to submit request";
    return { success: false, error: message };
  }
}

export async function verifySubscriptionStatus(
  query: string,
  customDeviceId?: string,
  customDeviceName?: string,
  targetPathwayId?: string,
): Promise<{
  status: "approved" | "pending" | "rejected" | "not_found" | "device_mismatch" | "pathway_mismatch";
  subscription?: PathwaySubscription;
  boundDeviceName?: string;
  errorMessage?: string;
}> {
  const clean = query.trim().toLowerCase();
  if (!clean)
    return { status: "not_found", errorMessage: "Please enter your email or reference code." };

  const currentDeviceId = customDeviceId || getOrCreateDeviceId();
  const currentDeviceName = customDeviceName || getDeviceFriendlyName();

  try {
    if (!supabase) return { status: "not_found", errorMessage: "Database connection unavailable." };

    // Search by email or reference code
    const isEmail = clean.includes("@");
    let queryBuilder = supabase.from("pathway_subscriptions").select("*");

    if (isEmail) {
      queryBuilder = queryBuilder.ilike("email", clean);
    } else {
      queryBuilder = queryBuilder.ilike("reference_code", clean.toUpperCase());
    }

    const { data, error } = await queryBuilder.order("created_at", { ascending: false });

    if (error || !data || data.length === 0) {
      return {
        status: "not_found",
        errorMessage: "No subscription record found for this email or reference code.",
      };
    }

    // If multiple entries exist, prioritize approved entries matching targetPathwayId, then any approved, then most recent
    const approvedSubs = (data as PathwaySubscription[]).filter((row) => row.status === "approved");
    const matchingApproved = approvedSubs.find((row) => hasPathwayAccess(row.pathway_id, targetPathwayId));
    const targetSub = (matchingApproved || approvedSubs[0] || data[0]) as PathwaySubscription;

    if (targetSub.status !== "approved") {
      return {
        status: (targetSub.status as "pending" | "rejected") || "not_found",
        subscription: targetSub,
        errorMessage:
          targetSub.status === "pending"
            ? "Your subscription is currently pending admin verification on WhatsApp."
            : "This subscription request was marked as rejected. Please contact BMS administration.",
      };
    }

    // CHECK PATHWAY SPECIFIC AUTHORIZATION
    if (targetPathwayId && !hasPathwayAccess(targetSub.pathway_id, targetPathwayId)) {
      const currentLabel =
        targetSub.pathway_id === "us-residency" || targetSub.pathway_id === "usmle"
          ? "U.S. Residency"
          : targetSub.pathway_id === "uk-residency" || targetSub.pathway_id === "uk-plab"
            ? "U.K. PLAB"
            : targetSub.pathway_id === "australia-residency" || targetSub.pathway_id === "amc"
              ? "Australian Medical"
              : targetSub.pathway_id === "canada-residency" || targetSub.pathway_id === "carms"
                ? "Canadian Medical (CaRMS)"
                : targetSub.pathway_id;
      const targetLabel =
        targetPathwayId === "us-residency" || targetPathwayId === "usmle"
          ? "U.S. Residency"
          : targetPathwayId === "uk-residency" || targetPathwayId === "uk-plab"
            ? "U.K. PLAB"
            : targetPathwayId === "australia-residency" || targetPathwayId === "amc"
              ? "Australian Medical"
              : targetPathwayId === "canada-residency" || targetPathwayId === "carms"
                ? "Canadian Medical (CaRMS)"
                : "Medical";
      return {
        status: "pathway_mismatch",
        subscription: targetSub,
        errorMessage: `You currently have an active subscription for the ${currentLabel} Pathway. To access the ${targetLabel} Pathway, you can purchase single access for this pathway or unlock all pathways with the All-Access Pass.`,
      };
    }

    // TARGET IS APPROVED: VERIFY DEVICE BINDING SECURITY
    const siteSettings = await getSiteSettings();
    const isDeviceBindingEnforced = siteSettings.enable_device_binding === "true";

    const boundId = targetSub.bound_device_id;
    const boundName = targetSub.last_device_name;

    if (!isDeviceBindingEnforced) {
      // Device binding is NOT enforced (toggle is OFF): Allow user in without lockout
      try {
        await supabase
          .from("pathway_subscriptions")
          .update({
            last_device_name: currentDeviceName,
            last_accessed_at: new Date().toISOString(),
          })
          .eq("id", targetSub.id);
      } catch {
        // ignore
      }

      return {
        status: "approved",
        subscription: targetSub,
      };
    }

    if (!boundId) {
      // First device to claim this approved subscription: bind device permanently
      try {
        await supabase
          .from("pathway_subscriptions")
          .update({
            bound_device_id: currentDeviceId,
            last_device_name: currentDeviceName,
            last_accessed_at: new Date().toISOString(),
          })
          .eq("id", targetSub.id);
      } catch (err) {
        console.warn("Could not save device binding (columns might be missing):", err);
      }

      const updatedSub: PathwaySubscription = {
        ...targetSub,
        bound_device_id: currentDeviceId,
        last_device_name: currentDeviceName,
      };

      return {
        status: "approved",
        subscription: updatedSub,
      };
    } else if (boundId === currentDeviceId) {
      // Authorized matching device! Update last active timestamp
      try {
        await supabase
          .from("pathway_subscriptions")
          .update({
            last_device_name: currentDeviceName,
            last_accessed_at: new Date().toISOString(),
          })
          .eq("id", targetSub.id);
      } catch {
        // ignore
      }

      return {
        status: "approved",
        subscription: targetSub,
      };
    } else {
      // DEVICE MISMATCH DETECTED!
      // This subscription code is already in use by another person / device.
      console.warn("Security Alert: Device mismatch on subscription", targetSub.reference_code);
      return {
        status: "device_mismatch",
        subscription: targetSub,
        boundDeviceName: boundName || "another device",
        errorMessage: `Security Protection: This subscription is already registered to ${boundName || "another device"}. Sharing subscription access across multiple users or devices is strictly prohibited. If you recently replaced your device, please contact BMS administration on WhatsApp to reset your device binding.`,
      };
    }
  } catch (err) {
    console.error("Error verifying subscription:", err);
    return { status: "not_found", errorMessage: "Error checking subscription status." };
  }
}

// ---------------------------------------------------------------------------
// 5. LOCAL SESSION STORAGE HELPERS & LIVE VALIDATION
// ---------------------------------------------------------------------------

export interface SavedSubscriptionSession {
  id?: string | undefined;
  email: string;
  reference_code: string;
  full_name: string;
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

export async function validateActiveSubscription(targetPathwayId?: string): Promise<{
  isValid: boolean;
  status: "approved" | "pending" | "rejected" | "not_found" | "device_mismatch" | "pathway_mismatch";
  subscription?: PathwaySubscription;
  reason?: string;
}> {
  if (typeof window === "undefined") {
    return { isValid: false, status: "not_found", reason: "SSR context" };
  }

  const session = getSavedSubscriptionSession(targetPathwayId);
  if (!session) {
    return { isValid: false, status: "not_found", reason: "No active subscription session" };
  }

  const clientDeviceId = getOrCreateDeviceId();
  const clientDeviceName = getDeviceFriendlyName();

  if (!session.id && !session.reference_code && !session.email) {
    clearSubscriptionSession(targetPathwayId);
    return { isValid: false, status: "not_found", reason: "Invalid session record" };
  }

  try {
    if (!supabase) {
      // Offline / database client unavailable: preserve active user session
      if (session.status === "approved" && hasPathwayAccess(session.pathway_id, targetPathwayId)) {
        return {
          isValid: true,
          status: "approved",
          subscription: session as unknown as PathwaySubscription,
        };
      }
      return { isValid: false, status: "not_found", reason: "Database client unavailable" };
    }

    // Build query using email if available, otherwise by reference_code or id
    let queryBuilder = supabase.from("pathway_subscriptions").select("*");

    if (session.email) {
      queryBuilder = queryBuilder.ilike("email", session.email.trim());
    } else if (session.reference_code && session.reference_code !== "PREVIOUS") {
      queryBuilder = queryBuilder.eq("reference_code", session.reference_code.toUpperCase());
    } else if (session.id) {
      queryBuilder = queryBuilder.eq("id", session.id);
    } else {
      clearSubscriptionSession(targetPathwayId);
      return { isValid: false, status: "not_found", reason: "No valid identifier to check" };
    }

    let { data, error } = await queryBuilder.order("created_at", { ascending: false });

    // Fallback if querying by email yielded no rows: check by reference code
    if ((!data || data.length === 0) && session.reference_code && session.reference_code !== "PREVIOUS") {
      const { data: refData, error: refError } = await supabase
        .from("pathway_subscriptions")
        .select("*")
        .eq("reference_code", session.reference_code.toUpperCase());
      if (!refError && refData && refData.length > 0) {
        data = refData;
        error = null;
      }
    }

    // TRANSIENT NETWORK ERROR HANDLING:
    // When switching tabs or waking from sleep, do NOT lock out users or wipe localStorage
    if (error) {
      console.warn("Network issue during subscription revalidation:", error.message);
      if (session.status === "approved" && hasPathwayAccess(session.pathway_id, targetPathwayId)) {
        return {
          isValid: true,
          status: "approved",
          subscription: session as unknown as PathwaySubscription,
        };
      }
      return { isValid: false, status: "not_found", reason: "Network error during subscription check" };
    }

    if (!data || data.length === 0) {
      clearSubscriptionSession(targetPathwayId);
      return {
        isValid: false,
        status: "not_found",
        reason: "Subscription record has been deleted or not found.",
      };
    }

    const approvedSubs = (data as PathwaySubscription[]).filter((row) => row.status === "approved");

    // Check if the exact subscription row from this session is in data
    const exactSub = (data as PathwaySubscription[]).find(
      (row) =>
        (session.id && row.id === session.id) ||
        (session.reference_code && row.reference_code === session.reference_code),
    );

    let currentSub: PathwaySubscription | undefined;
    if (exactSub && exactSub.status === "approved" && hasPathwayAccess(exactSub.pathway_id, targetPathwayId)) {
      currentSub = exactSub;
    } else {
      const matchingApproved = approvedSubs.find((row) => hasPathwayAccess(row.pathway_id, targetPathwayId));
      currentSub =
        matchingApproved ||
        (exactSub?.status === "approved" ? exactSub : undefined) ||
        approvedSubs[0] ||
        (exactSub || data[0]);
    }

    if (!currentSub || currentSub.status !== "approved") {
      const notApprovedSub = currentSub || data[0];
      if (notApprovedSub?.status === "rejected") {
        clearSubscriptionSession(targetPathwayId);
      }
      return {
        isValid: false,
        status: (notApprovedSub?.status as "pending" | "rejected") || "not_found",
        subscription: notApprovedSub,
        reason: `Subscription is marked as ${notApprovedSub?.status} by administrator.`,
      };
    }

    // CHECK PATHWAY SPECIFIC AUTHORIZATION
    if (targetPathwayId && !hasPathwayAccess(currentSub.pathway_id, targetPathwayId)) {
      return {
        isValid: false,
        status: "pathway_mismatch",
        subscription: currentSub,
        reason: `Your active subscription is for ${
          currentSub.pathway_id === "us-residency" || currentSub.pathway_id === "usmle"
            ? "U.S. Residency"
            : currentSub.pathway_id === "uk-residency" || currentSub.pathway_id === "uk-plab"
              ? "U.K. PLAB"
              : currentSub.pathway_id === "australia-residency" || currentSub.pathway_id === "amc"
                ? "Australian Medical"
                : currentSub.pathway_id === "canada-residency" || currentSub.pathway_id === "carms"
                  ? "Canadian Medical (CaRMS)"
                  : currentSub.pathway_id
        }. You can unlock this pathway individually or upgrade to the All-Access Pass.`,
      };
    }

    // CHECK DEVICE BINDING SECURITY
    const siteSettings = await getSiteSettings();
    const isDeviceBindingEnforced = siteSettings.enable_device_binding === "true";

    if (isDeviceBindingEnforced) {
      if (currentSub.bound_device_id && currentSub.bound_device_id !== clientDeviceId) {
        clearSubscriptionSession(targetPathwayId);
        return {
          isValid: false,
          status: "device_mismatch",
          subscription: currentSub,
          reason: `Security Violation: This subscription is registered to another device (${currentSub.last_device_name || "another device"}). Account sharing is not permitted.`,
        };
      }

      // If not yet bound, bind it now
      if (!currentSub.bound_device_id) {
        try {
          await supabase
            .from("pathway_subscriptions")
            .update({
              bound_device_id: clientDeviceId,
              last_device_name: clientDeviceName,
              last_accessed_at: new Date().toISOString(),
            })
            .eq("id", currentSub.id);
        } catch {
          // ignore
        }
        currentSub.bound_device_id = clientDeviceId;
        currentSub.last_device_name = clientDeviceName;
      }
    }

    saveSubscribedSession(currentSub);
    return {
      isValid: true,
      status: "approved",
      subscription: currentSub,
    };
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
}


// ---------------------------------------------------------------------------
// 6. ADMIN OPERATIONS
// ---------------------------------------------------------------------------

export async function getAllSubscriptions(): Promise<PathwaySubscription[]> {
  try {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from("pathway_subscriptions")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error getting subscriptions:", error);
      return [];
    }

    return (data || []) as PathwaySubscription[];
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

    if (adminPasscode) {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "bms_admin_update_subscription",
        {
          p_admin_passcode: adminPasscode,
          p_subscription_id: id,
          p_status: status,
          p_notes: notes ?? null,
        },
      );

      if (!rpcError && rpcData?.success) {
        return true;
      }
    }

    const payload: Record<string, unknown> = {
      status,
      notes: notes ?? null,
    };

    if (status === "approved") {
      payload["approved_at"] = new Date().toISOString();
    } else {
      payload["approved_at"] = null;
    }

    const { error } = await supabase.from("pathway_subscriptions").update(payload).eq("id", id);

    if (error) {
      console.error("Error updating status:", error);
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

    if (adminPasscode) {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "bms_admin_delete_subscription",
        {
          p_admin_passcode: adminPasscode,
          p_subscription_id: id,
        },
      );

      if (!rpcError && rpcData?.success) {
        return true;
      }
    }

    const { error } = await supabase.from("pathway_subscriptions").delete().eq("id", id);

    if (error) {
      console.error("Error deleting subscription:", error);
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

    if (adminPasscode) {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "bms_admin_update_subscription",
        {
          p_admin_passcode: adminPasscode,
          p_subscription_id: subId,
          p_reset_device: true,
        },
      );

      if (!rpcError && rpcData?.success) {
        return { success: true };
      }
    }

    const { error } = await supabase
      .from("pathway_subscriptions")
      .update({
        bound_device_id: null,
        last_device_name: null,
      })
      .eq("id", subId);

    if (error) {
      console.error("Error resetting device:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to reset device";
    return { success: false, error: msg };
  }
}

export async function unbindAllSubscriptionDevices(): Promise<{
  success: boolean;
  count?: number;
  error?: string;
}> {
  try {
    if (!supabase) return { success: false, error: "Database not connected" };

    const { data, error } = await supabase
      .from("pathway_subscriptions")
      .update({
        bound_device_id: null,
        last_device_name: null,
      })
      .not("bound_device_id", "is", null)
      .select("id");

    if (error) {
      console.error("Error unbinding all devices:", error);
      return { success: false, error: error.message };
    }

    return { success: true, count: data?.length || 0 };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to unbind all devices";
    return { success: false, error: msg };
  }
}
