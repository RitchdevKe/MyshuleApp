import React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

/**
 * Honest empty state for engagement features that have no database table yet.
 * Shows what the feature will do and links to the real data that exists today.
 */
export default function ComingSoon({
  icon: Icon,
  title,
  description,
  needs,
  links,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  needs: string;
  links?: { href: string; label: string }[];
}) {
  return (
    <div className="p-6">
      <div className="max-w-2xl mx-auto my-12 text-center border border-dashed border-slate-300 rounded-3xl p-10 bg-white">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-4">
          <Icon className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-black text-slate-800 mb-2">{title}</h2>
        <p className="text-sm text-slate-600 font-medium mb-4">{description}</p>
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 inline-block">
          Not available yet: {needs} Nothing is shown here until real records can be saved.
        </p>
        {links && links.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 mt-6">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="px-4 py-2 rounded-xl bg-primary-900 text-white text-sm font-bold hover:bg-primary-800">
                {l.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
