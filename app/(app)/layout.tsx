import KudosHost from "@/components/Kudos";
import Nav from "@/components/Nav";
import PropertyProvider from "@/components/PropertyProvider";
import QueueSync from "@/components/QueueSync";
import ResumeLaunch from "@/components/ResumeLaunch";
import { Suspense } from "react";
import ServiceWorker from "@/components/ServiceWorker";
import SupportBanner from "@/components/SupportBanner";
import Telemetry from "@/components/Telemetry";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <PropertyProvider>
      <SupportBanner />
      <Nav />
      <QueueSync />
      <ServiceWorker />
      <Suspense>
        <ResumeLaunch />
      </Suspense>
      <Telemetry />
      <KudosHost />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 md:pb-10 print:max-w-none print:p-0">{children}</main>
    </PropertyProvider>
  );
}
