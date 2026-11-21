import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { signInFromFrame, useFramed, useNeedsStorageAccess } from "../lib/framed";
import { Link } from "../lib/nav";
import { afterWrite } from "../lib/queries";

/**
 * Sign in, back to next. A link to the sign-in page; inside another site's
 * frame (plans/67) a button instead, since the providers refuse frames:
 * where the browser holds back the person's own cookies until asked, it
 * asks (Use your Menagerie sign-in) and reloads, and otherwise, or when
 * refused, it opens sign-in in a new tab and reads the session again on
 * the way back.
 */
export function SignIn({ next, className, children }: { next: string; className: string; children: ReactNode }) {
  const framed = useFramed();
  const needsAccess = useNeedsStorageAccess(framed);
  const router = useRouter();
  const queryClient = useQueryClient();
  if (!framed) return <Link to={`/login?next=${encodeURIComponent(next)}`} className={className}>{children}</Link>;
  const click = () => signInFromFrame(next, () => void afterWrite(queryClient, router, "all"), needsAccess);
  return <button type="button" className={className} onClick={click}>{needsAccess ? "Use your Menagerie sign-in" : children}</button>;
}
