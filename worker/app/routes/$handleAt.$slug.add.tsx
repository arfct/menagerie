import { createFileRoute } from "@tanstack/react-router";
import { AddMode } from "../components/modes/others";

export const Route = createFileRoute("/$handleAt/$slug/add")({ component: AddMode });
