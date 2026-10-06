import { createFileRoute } from "@tanstack/react-router";
import { AddMode } from "../components/modes/others";

export const Route = createFileRoute("/saved/add")({ component: AddMode });
