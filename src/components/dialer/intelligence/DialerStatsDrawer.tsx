import * as React from "react";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { BarChart3 } from "lucide-react";
import { buildTodayStats } from "./dialer-stats-config";
import { useTodayCalls } from "@/hooks/useCommsData";
import { computeCallStats } from "@/lib/call-stats";

interface DialerStatsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DialerStatsDrawer({ open, onOpenChange }: DialerStatsDrawerProps) {
  const { data: rows = [], isLoading } = useTodayCalls();
  const todayStats = buildTodayStats(computeCallStats(rows));
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[400px] sm:w-[440px] overflow-auto">
        <SheetHeader className="pb-4 border-b border-border">
          <SheetTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            Dialer Stats
          </SheetTitle>
        </SheetHeader>

        <div className="py-5 space-y-6">
          {/* Today's Numbers */}
          <div>
            <h3 className="text-[11px] font-semibold text-muted-foreground tracking-wider uppercase mb-3">Today's Performance</h3>
            <div className="grid grid-cols-2 gap-2.5">
              {todayStats.map((stat) => (
                <div key={stat.label} className="flex items-center gap-2.5 p-3 rounded-lg border border-border/50 bg-muted/20">
                  <div className={cn("w-8 h-8 rounded-md flex items-center justify-center", stat.bgColor)}>
                    <stat.icon className={cn("h-4 w-4", stat.color)} />
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wide">{stat.label}</div>
                    <div className="text-lg font-bold text-foreground tabular-nums">{stat.value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {!isLoading && rows.length === 0 && (
            <p className="text-xs text-muted-foreground">No calls yet today. Stats update as you make calls.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
