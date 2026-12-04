import Link from "next/link";
import React from "react";
import { ModeToggle } from "../ModeToggle";
import { navItems } from "@/lib/constants";
import MobileNav from "../MobileNav";
import NavBarClient from "./NavBarClient";
import SemesterSwitcher from "./SemesterSwitcher";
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
      <header className="justify-between items-center px-4 py-2 bg-secondary text-primary flex">
        <div className="flex items-center space-x-4">
          <MobileNav />
          <h1 className="text-xl font-bold">Why Stars</h1>
        </div>
        <nav className="space-x-4 flex-row items-center md:flex hidden">
          {Array.from(navItems).map(([key, value]) => (
            <Link key={key} href={value} className="nav-button px-4">
              {key}
            </Link>
          ))}
        </nav>
        <div className="flex items-center space-x-4">
          {semesterData && (
            <SemesterSwitcher
              semesters={semesterData.semesters}
              selected={semesterData.selected}
            />
          )}
          <ModeToggle />
          <NavBarClient />
        </div>
      </header>
    </>
  );
};

export default NavBar;
