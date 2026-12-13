"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import Loader from "@/components/Loader";
import PageShell, { panel } from "@/components/PageShell";

export default function Contributors() {
  const [contributors, setContributors] = useState([]);

  useEffect(() => {
    const getContributors = async () => {
      const res = await fetch("/api/contributors");
      const data = await res.json();
      setContributors(data.contributors);
    };

    getContributors();
  }, []);

  const list = (contributors as any[])
    .filter((c) => c.name !== "vercel[bot]")
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  return (
    <PageShell>
      <section className={`${panel} h-full flex flex-col`}>
        <header className="shrink-0 px-6 py-5 border-b border-zinc-200 dark:border-zinc-800">
          <h1 className="text-3xl leading-tight">Contributors</h1>
          <p className="text-zinc-500">
            A big thank you to everyone who helped make Lexit possible.
          </p>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          {list.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-x-4 gap-y-6">
              {list.map((contributor) => (
                <a
                  key={contributor.name}
                  href={contributor.profile}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col items-center"
                >
                  <Image
                    src={contributor.avatar}
                    alt={contributor.name}
                    width={72}
                    height={72}
                    className="rounded-full ring-1 ring-zinc-200 dark:ring-zinc-800 group-hover:ring-zinc-400 transition"
                  />
                  <p className="mt-2 text-center text-sm truncate max-w-full group-hover:underline">
                    {contributor.name}
                  </p>
                </a>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-64 w-full">
              <Loader />
            </div>
          )}
        </div>
      </section>
    </PageShell>
  );
}
