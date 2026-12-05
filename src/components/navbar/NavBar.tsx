import Link from "next/link";
import React from "react";
import { ModeToggle } from "../ModeToggle";
import { navItems } from "@/lib/constants";
import MobileNav from "../MobileNav";
import NavBarClient from "./NavBarClient";
import SemesterSwitcher from "./SemesterSwitcher";
import SemesterSync from "./SemesterSync";
import {
  formatSemester,
  getAvailableSemesters,
  getSelectedSemester,
} from "@/lib/semester";

async function loadSemesters() {
  try {
    const [available, selected] = await Promise.all([
      getAvailableSemesters(),
      getSelectedSemester(),
    ]);
    return {
      selected,
      semesters: available.map((s) => ({ value: s, label: formatSemester(s) })),
    };
  } catch (err) {
    // the header must still render if the data bucket is unreachable
    console.error("Failed to load semesters:", err);
    return null;
  }
}

const NavBar = async () => {
  const semesterData = await loadSemesters();
  return (
    <>
      {semesterData && (
        <SemesterSync
          semesters={semesterData.semesters.map((s) => s.value)}
          selected={semesterData.selected}
        />
      )}
      <header className="justify-between items-center gap-2 px-4 py-2 bg-secondary text-primary flex">
        <div className="flex items-center gap-3 min-w-0">
          <MobileNav semesterData={semesterData} />
          <h1 className="text-xl font-bold whitespace-nowrap">Why Stars</h1>
        </div>
        <nav className="space-x-4 flex-row items-center md:flex hidden">
          {Array.from(navItems).map(([key, value]) => (
            <Link key={key} href={value} className="nav-button px-4">
              {key}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 md:gap-4 shrink-0">
          {/* on mobile the switcher is in the menu (MobileNav) */}
          {semesterData && (
            <div className="hidden md:block">
              <SemesterSwitcher
                semesters={semesterData.semesters}
                selected={semesterData.selected}
              />
            </div>
          )}
          <ModeToggle />
          <NavBarClient />
        </div>
      </header>
    </>
  );
};

export default NavBar;
