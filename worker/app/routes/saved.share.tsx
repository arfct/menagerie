import { createFileRoute } from "@tanstack/react-router";
import { ShareMode } from "../components/modes/others";

export const Route = createFileRoute("/saved/share")({ component: ShareMode });
