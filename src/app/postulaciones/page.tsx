import type { Metadata } from "next";
import ApplicationsBoard from "@/app/components/Applications/ApplicationsBoard";

export const metadata: Metadata = { title: "Postulaciones | TailorCV" };

export default function ApplicationsPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="container mx-auto px-4">
        <ApplicationsBoard />
      </div>
    </div>
  );
}
