import type { UsageReport } from "../../shared/types";
import type { AppContext } from "../app-context";
import { UsageCache } from "../usage";
import type { Handlers } from "./register";

export function usageHandlers(ctx: AppContext): Pick<Handlers, "getUsage"> {
  const cache = new UsageCache();
  return {
    getUsage() {
      const { store, threads } = ctx;
      store.refresh();
      const report: UsageReport = { entries: [], pricing: {} };
      for (const meta of store.threads) {
        const running = threads.runningEvents(meta.id);
        const entries = running
          ? cache.entries(meta, 0, () => running)
          : cache.entries(meta, store.threadVersion(meta.id), () => store.loadThread(meta.id).events);
        if (entries.length === 0) continue;
        report.entries.push(...entries);
        report.pricing[meta.id] = ctx.pricing(meta.id);
      }
      cache.keep(new Set(store.threads.map((t) => t.id)));
      return report;
    },
  };
}
