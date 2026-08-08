import React from "react";
import ReactDOM from "react-dom/client";
import i18n from "@shared/src/i18n";
import { I18nextProvider } from "react-i18next";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "../../shared/styles/global.css";
import "../../shared/styles/components.css";
import "../../shared/styles/utilities.css";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nextProvider i18n={i18n}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </I18nextProvider>
  </React.StrictMode>
);
