import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/budget/SettingsDialog";
import { z } from "zod";

const settingsSearchSchema = z.object({
  tab: z.string().optional(),
});

export const Route = createFileRoute("/settings")({
  validateSearch: settingsSearchSchema,
  head: () => ({
    meta: [
      { title: "Settings — Pacific Budget" },
      { name: "description", content: "Manage budgets, categories, sync options, security and theme displays." },
    ],
  }),
  component: SettingsPage,
});

