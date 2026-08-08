import React from "react";
import ReactDOM from "react-dom/client";
import "@shared/src/i18n";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "../../shared/styles/global.css";
import "../../shared/styles/components.css";
import "../../shared/styles/utilities.css";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
