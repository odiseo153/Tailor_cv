import type { Metadata } from "next";
import InsightsView from "@/app/components/Insights/InsightsView";

export const metadata: Metadata = { title: "Insights | TailorCV" };

export default function InsightsPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="container mx-auto max-w-6xl px-4">
        <InsightsView />
      </div>
    </div>
  );
}
