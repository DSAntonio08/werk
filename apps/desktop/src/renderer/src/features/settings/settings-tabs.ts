import { ShieldIcon, SparkIcon } from "@/components/icons";

export const SETTINGS_TABS = [
  {
    id: "models",
    label: "Models",
    icon: SparkIcon,
    blurb: "Choose which models you can chat with, and how they connect.",
  },
  { id: "agent", label: "Agent", icon: ShieldIcon, blurb: "Control how Rokura works on your behalf." },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];
