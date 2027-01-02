import { createFileRoute } from "@tanstack/react-router";
import { ResourcesPage } from "@/components/pages";
import { resourcesQueryOptions, siteSettingsQueryOptions } from "@/lib/subscriptions";

export const Route = createFileRoute("/resources")({
  validateSearch: (search: Record<string, unknown>): { category?: string | undefined } => {
    const raw = search["category"];
    return typeof raw === "string" && raw.trim() ? { category: raw.trim() } : {};
  },
  loader: async ({ context }) => {
    await Promise.allSettled([
      context.queryClient.ensureQueryData(resourcesQueryOptions),
      context.queryClient.ensureQueryData(siteSettingsQueryOptions),
    ]);
  },
  head: () => ({
    meta: [
      { title: "BMS Resources | Practical Career Guides" },
      {
        name: "description",
        content: "Search practical medical career, research, postgraduate, and exam resources.",
      },
      { property: "og:title", content: "BMS Resources | Practical Career Guides" },
      {
        property: "og:description",
        content: "Search practical medical career, research, postgraduate, and exam resources.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResourcesPage,
});
