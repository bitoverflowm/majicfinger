import {
  BookOpen,
  Columns2,
  Globe2,
  LayoutDashboard,
  LineChart,
  Plug,
  Users,
} from "lucide-react";
import { SHELL_PRODUCTS } from "@/lib/projectsShellLaunch";

/**
 * Icon + color chips for Projects product tabs and blank-dashboard shortcuts.
 * Keep both surfaces on this map — do not invent a parallel palette.
 */
export const SHELL_PRODUCT_STYLE = {
  "war-room": { icon: Globe2, tint: "text-[#0d99ff]", chip: "bg-[#0d99ff]/15" },
  historical: { icon: BookOpen, tint: "text-[#a259ff]", chip: "bg-[#a259ff]/15" },
  present: { icon: LayoutDashboard, tint: "text-[#f24e1e]", chip: "bg-[#f24e1e]/15" },
  markets: { icon: LineChart, tint: "text-[#14ae5c]", chip: "bg-[#14ae5c]/15" },
  holders: { icon: Users, tint: "text-[#e6a919]", chip: "bg-[#e6a919]/15" },
  "kalshi-vs-polymarket": {
    icon: Columns2,
    tint: "text-[#2E5CFF]",
    chip: "bg-gradient-to-r from-[#28CC95]/20 to-[#2E5CFF]/20",
  },
  integrations: { icon: Plug, tint: "text-[#0d99ff]", chip: "bg-[#0d99ff]/12" },
};

/** Projects product tabs / blank-dashboard project shortcuts (shared). */
export const SHELL_PRODUCT_TABS = SHELL_PRODUCTS.map((product) => ({
  ...product,
  ...(SHELL_PRODUCT_STYLE[product.id] || SHELL_PRODUCT_STYLE.integrations),
}));
