import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./bench.css";
import "./sleeve/sleeve.css";

// Routes and run picks set their own scroll target. Restoring the sheet's
// previous position here would scroll the newly opened page off screen.
history.scrollRestoration = "manual";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
