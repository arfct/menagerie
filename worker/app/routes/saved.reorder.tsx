import { createFileRoute } from "@tanstack/react-router";
import { ReorderMode } from "../components/modes/others";

export const Route = createFileRoute("/saved/reorder")({ component: ReorderMode });
