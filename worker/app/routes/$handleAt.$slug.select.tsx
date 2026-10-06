import { createFileRoute } from "@tanstack/react-router";
import { SelectMode } from "../components/modes/SelectMode";

export const Route = createFileRoute("/$handleAt/$slug/select")({ component: SelectMode });
