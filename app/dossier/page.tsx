import { Suspense } from "react";
import Dossier from "./dossier";
import { LoadingState, PageHeader } from "../../components/ui";

function DossierFallback() {
  return <div className="page-stack"><PageHeader eyebrow="Crime Dossier" title="Evidence files" description="Structured evidence for suspicious activity." /><LoadingState label="Loading dossier…" /></div>;
}

export default function DossierPage() {
  return <Suspense fallback={<DossierFallback />}><Dossier /></Suspense>;
}