import { cn } from "@/lib/utils";

/** Heading for a section of the planner sidebar (Modules, Exams). */
export default function SectionHeading({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2
      className={cn(
        "w-full mt-6 mb-1 pb-1 text-lg font-bold tracking-tight border-b-2 border-primary",
        className
      )}
    >
      {children}
    </h2>
  );
}
