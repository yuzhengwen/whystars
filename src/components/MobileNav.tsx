"use client";
import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Menu as MenuIcon } from "lucide-react";
import Link from "next/link";
import { navItems } from "@/lib/constants";
import SemesterSwitcher from "./navbar/SemesterSwitcher";

type Props = {
  /** Semester picker data; null/omitted for no picker (e.g. landing page). */
  semesterData?: {
    selected: string;
    semesters: { value: string; label: string }[];
  } | null;
};

/** Hamburger menu for small screens: nav links and the semester switcher. */
export default function MobileNav({ semesterData = null }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label="Open menu"
          className="md:hidden flex items-center text-primary cursor-pointer"
        >
          <MenuIcon size={24} />
        </button>
      </SheetTrigger>
      <SheetContent side="left">
        {/* required for screen readers; not shown */}
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <div className="flex flex-col items-start pt-8">
          {Array.from(navItems).map(([key, value]) => (
            <Link
              key={key}
              href={value}
              className="hover:text-accent p-4"
              onClick={() => setOpen(false)}
            >
              {key}
            </Link>
          ))}
        </div>
        {semesterData && (
          <div className="flex flex-col gap-2 px-4 pt-2">
            <span className="text-sm text-muted-foreground">Semester</span>
            <SemesterSwitcher
              semesters={semesterData.semesters}
              selected={semesterData.selected}
              triggerClassName="w-full"
              onSwitched={() => setOpen(false)}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
