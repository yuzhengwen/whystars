import PaginatedMods from "@/components/modspage/PaginatedMods";
import SearchForm from "@/components/SearchForm";
import { Spinner } from "@/components/ui/spinner";
import React, { Suspense } from "react";
import { formatSemester, getSelectedSemester } from "@/lib/semester";

const page = async ({
  searchParams,
}: {
  searchParams: Promise<{ query?: string; page?: string }>;
}) => {
  const { query = "", page = "1" } = await searchParams;
  const semester = await getSelectedSemester();

  return (
    <>
      <section className="flex flex-col items-center justify-start">
        <h1 className="text-3xl font-bold mb-4">Find Mods</h1>
        <h3 className="text-lg text-gray-500 mb-2">{formatSemester(semester)}</h3>
        <SearchForm />
        <p className="text-30-semibold mb-2">
          {query ? `Searching for "${query}"` : "Showing All mods"}
        </p>
      </section>
      <Suspense
        key={semester}
        fallback={
          <div className="flex flex-col items-center justify-center mt-24 gap-4">
            <Spinner size={"large"}/>
            <div>Loading Mods...</div>
          </div>
        }
      >
        <PaginatedMods query={query} page={page} />
      </Suspense>
    </>
  );
};

export default page;
