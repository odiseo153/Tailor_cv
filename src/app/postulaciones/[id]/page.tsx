import type { Metadata } from "next";
import ApplicationDetail from "@/app/components/Applications/ApplicationDetail";

export const metadata: Metadata = { title: "Postulación | TailorCV" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="container mx-auto px-4">
        <ApplicationDetail id={id} />
      </div>
    </div>
  );
}
