import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CartPage } from "@/pages/cart";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <CartPage />
  </StrictMode>,
);
