import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Dashboard } from "./Dashboard";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");

const client = new QueryClient();
createRoot(root).render(<QueryClientProvider client={client}><Dashboard /></QueryClientProvider>);
