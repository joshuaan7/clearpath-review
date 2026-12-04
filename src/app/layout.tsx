import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { dismissIntro, markActivitySeen, resetDemoAction, setPersona } from "@/app/actions";
import { Menu } from "@/components/Menu";
import { buttonClass, cx } from "@/components/ui";
import { formatAgo } from "@/lib/format";
import { notificationsFor } from "@/lib/queries";
import { activitySeenAt, getPersona, introDismissed } from "@/lib/session";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ClearPath Marketing Review",
  description: "Marketing compliance review for ClearPath Financial (a fictional lender). Take-home demo.",
};

// Every page shows live data for the current persona.
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const persona = await getPersona();
  const [notes, hideIntro, seenAt] = await Promise.all([notificationsFor(persona.id), introDismissed(), activitySeenAt(persona.id)]);
  const unread = new Set(notes.filter((n) => n.at.getTime() > seenAt).map((n) => n.id));
  // Closing the menu marks read up to the newest item shown, not the moment it closed,
  // so something that arrives while it's open stays unread.
  const newestShown = Math.max(0, ...notes.map((n) => n.at.getTime()));
  const nav =
    persona.id === "dana"
      ? [
          { href: "/queue", label: "Review queue" },
          { href: "/metrics", label: "Metrics" },
          { href: "/rules", label: "Rules & terms" },
        ]
      : [
          { href: "/submissions", label: "My submissions" },
          { href: "/submissions/new", label: "New submission" },
          { href: "/rules", label: "Rules & terms" },
        ];

  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid size-6 place-items-center rounded bg-indigo-600 text-xs font-bold text-white">CP</span>
              <span>
                ClearPath <span className="font-normal text-zinc-500">Marketing Review</span>
              </span>
            </Link>
            <nav className="flex flex-wrap gap-1 text-sm">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="rounded px-2 py-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900">
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-3">
              <Menu className="relative" onClose={unread.size ? markActivitySeen.bind(null, newestShown) : undefined}>
                <summary className="flex cursor-pointer list-none items-center gap-1 rounded px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100">
                  Activity
                  {unread.size ? (
                    <span className="rounded-full bg-indigo-600 px-1.5 text-xs text-white">
                      {unread.size}
                      <span className="sr-only"> new</span>
                    </span>
                  ) : null}
                </summary>
                <div className="absolute right-0 z-20 mt-2 w-80 rounded-lg border border-zinc-200 bg-white p-2 shadow-lg">
                  <p className="px-2 py-1 text-xs font-medium text-zinc-500">
                    {persona.id === "dana" ? "New and resubmitted work" : "Updates from compliance"}
                  </p>
                  {notes.length === 0 ? <p className="px-2 py-3 text-sm text-zinc-500">Nothing yet.</p> : null}
                  {notes.map((n) => (
                    <Link
                      key={n.id}
                      href={persona.id === "dana" ? `/review/${n.submissionId}` : `/submissions/${n.submissionId}`}
                      className="block rounded px-2 py-1.5 text-sm hover:bg-zinc-50"
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        {unread.has(n.id) ? (
                          <>
                            <span className="size-1.5 shrink-0 rounded-full bg-indigo-600" aria-hidden />
                            <span className="sr-only">New:</span>
                          </>
                        ) : null}
                        {n.title}
                      </span>
                      <span className="block text-xs text-zinc-500">
                        {n.actor}: {n.message} · {formatAgo(n.at)}
                      </span>
                    </Link>
                  ))}
                  <p className="px-2 pt-2 text-xs text-zinc-400">In production these would also go out by email or Slack.</p>
                </div>
              </Menu>

              <div className="flex items-center rounded-md bg-zinc-100 p-0.5 text-sm" role="group" aria-label="Switch persona">
                {(["dana", "sam"] as const).map((p) => (
                  <form key={p} action={setPersona.bind(null, p)}>
                    <button
                      className={cx(
                        "rounded px-2.5 py-1",
                        persona.id === p ? "bg-white font-medium shadow-sm" : "text-zinc-500 hover:text-zinc-800",
                      )}
                    >
                      {p === "dana" ? "Dana · Compliance reviewer" : "Sam · Marketer"}
                    </button>
                  </form>
                ))}
              </div>

              <Menu className="relative">
                <summary className="cursor-pointer list-none rounded px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100">Demo ▾</summary>
                <div className="absolute right-0 z-20 mt-2 w-64 space-y-1 rounded-lg border border-zinc-200 bg-white p-2 text-sm shadow-lg">
                  <form action={resetDemoAction}>
                    <button className="w-full rounded px-2 py-1.5 text-left hover:bg-zinc-50">
                      Reset demo data
                      <span className="block text-xs text-zinc-500">Puts the queue back to how it started.</span>
                    </button>
                  </form>
                  {persona.id === "dana" ? (
                    <a href="/api/export" className="block rounded px-2 py-1.5 hover:bg-zinc-50">
                      Export decisions (CSV)
                      <span className="block text-xs text-zinc-500">The log that used to live in Excel.</span>
                    </a>
                  ) : null}
                  <a href="https://github.com/joshuaan7/clearpath-review" className="block rounded px-2 py-1.5 hover:bg-zinc-50">
                    README and code
                  </a>
                </div>
              </Menu>
            </div>
          </div>
        </header>

        {!hideIntro ? (
          <div className="border-b border-indigo-100 bg-indigo-50">
            <div className="mx-auto flex max-w-7xl items-start gap-4 px-4 py-3 text-sm text-indigo-950">
              <div className="flex-1 space-y-1.5">
                <p>
                  <strong>A working demo for a fictional lender, ClearPath Financial.</strong> You&apos;re{" "}
                  {persona.id === "dana" ? (
                    <>
                      <strong>Dana</strong>, who checks every ad against lending law before it runs.
                    </>
                  ) : (
                    <>
                      <strong>Sam</strong>, a marketer who needs ads approved by compliance before they run.
                    </>
                  )}
                </p>
                <ol className="list-decimal space-y-0.5 pl-5">
                  {persona.id === "dana" ? (
                    <>
                      <li>
                        Open a piece in the queue. Try the <strong>MoneyMaven TikTok script</strong>: an affiliate hid a note in it
                        telling the AI to approve it.
                      </li>
                      <li>Answer each flag: real issue or not an issue. The next one opens on its own.</li>
                      <li>
                        Decide. <strong>Approve with edits</strong> applies the suggested fixes, with no round trip to marketing.
                      </li>
                      <li>
                        Switch to <strong>Sam</strong> in the header to submit your own ad.
                      </li>
                    </>
                  ) : (
                    <>
                      <li>
                        <strong>New submission</strong>, then pick a sample (or paste your own ad).
                      </li>
                      <li>
                        <strong>Run pre-check</strong> runs the same checks compliance uses, live, in a few seconds.
                      </li>
                      <li>
                        Submit, then switch to <strong>Dana</strong> in the header to review it.
                      </li>
                    </>
                  )}
                </ol>
                <p className="text-indigo-900/70">Demo menu → Reset demo data puts everything back.</p>
              </div>
              <form action={dismissIntro}>
                <button className={buttonClass.ghost}>Got it</button>
              </form>
            </div>
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>

        <footer className="border-t border-zinc-200 py-4 text-center text-xs text-zinc-400">
          Fictional company and demo data. Rule citations checked against primary sources; not legal advice.
        </footer>
      </body>
    </html>
  );
}
