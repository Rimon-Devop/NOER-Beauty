"use client";

import type { AnchorHTMLAttributes, ReactNode } from "react";
import { handleAnchorClick } from "@/lib/navigation";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  /** Target section id, without the leading '#'. */
  to: string;
  children: ReactNode;
  onNavigate?: () => void;
};

/**
 * A real in-page anchor (works without JavaScript) enhanced with the
 * site's section navigation: smooth scroll or cinematic cut, plus focus.
 */
export function AnchorLink({ to, children, onNavigate, onClick, ...rest }: Props) {
  return (
    <a
      href={`#${to}`}
      onClick={(event) => {
        onClick?.(event);
        handleAnchorClick(event, to, onNavigate);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
