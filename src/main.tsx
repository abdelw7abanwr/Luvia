import React from "react";
import ReactDOM from "react-dom/client";
import { applyTheme, getInitialTheme } from "./hooks/useTheme";
import "./i18n";
import "./index.css";
import App from "./App";

applyTheme(getInitialTheme());

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
