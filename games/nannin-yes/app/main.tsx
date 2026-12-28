import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/biz-udpgothic/400.css";
import "@fontsource/biz-udpgothic/700.css";
import "@fontsource/zen-kaku-gothic-new/500.css";
import "@fontsource/zen-kaku-gothic-new/700.css";
import "@fontsource/zen-kaku-gothic-new/900.css";
import "@fontsource/barlow-condensed/latin-500.css";
import "@fontsource/barlow-condensed/latin-700.css";
import { App } from "./App";
import { TapFeedback } from "./components/TapFeedback";
import "./globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <TapFeedback />
  </StrictMode>,
);
