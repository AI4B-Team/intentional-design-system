import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
const App = lazy(() => import("./App.tsx"));
const PublicSigning = lazy(() => import("./pages/PublicSigning"));
import "./index.css";
import { initSentry } from "./lib/sentry";

const isSigning = window.location.pathname.startsWith("/sign/");
if (!isSigning) initSentry();
const root = document.getElementById("root");
if (root) createRoot(root).render(<Suspense fallback={<div role="status">Loading…</div>}>
  {isSigning ? <TooltipProvider><BrowserRouter><Routes><Route path="/sign/:token" element={<PublicSigning />} /></Routes></BrowserRouter></TooltipProvider> : <App />}
</Suspense>);
