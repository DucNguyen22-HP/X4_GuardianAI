import { Suspense } from "react";
import Intervention from "./intervention";
import { LoadingState, PageHeader } from "../../components/ui";

function InterventionFallback() {
  return <div className="page-stack"><PageHeader eyebrow="AI Protection" title="AI Intervention" /><LoadingState label="Loading intervention…" /></div>;
}

export default function InterventionPage() {
  return <Suspense fallback={<InterventionFallback />}><Intervention /></Suspense>;
}