import { createFileRoute, Link } from '@tanstack/react-router';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { ArrowRight, BookOpen, Download, Rocket } from 'lucide-react';
import { baseOptions } from '@/lib/layout.shared';
import { appName, siteUrl } from '@/lib/shared';

export const Route = createFileRoute('/')({
  component: Home,
  head: () => ({
    meta: [{ property: 'og:url', content: `${siteUrl}/` }],
    links: [{ rel: 'canonical', href: `${siteUrl}/` }],
  }),
});

const entries = [
  {
    to: 'getting-started/quickstart',
    icon: Rocket,
    title: 'Get started',
    body: 'Open Envision, find your way around, and create your first task.',
  },
  {
    to: 'admin/installation',
    icon: Download,
    title: 'Install & set up',
    body: 'Install from the Frappe Cloud Marketplace and give your team access.',
  },
  {
    to: 'guide/board',
    icon: BookOpen,
    title: 'Using Envision',
    body: 'Boards, tasks, modules, milestones, saved views and your inbox.',
  },
] as const;

function Home() {
  return (
    <HomeLayout {...baseOptions()}>
      {/* HomeLayout already renders <main> */}
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-16">
        <img
          src="/envision.svg"
          alt=""
          width={56}
          height={56}
          className="mb-6 size-14 rounded-2xl"
        />
        <h1 className="text-4xl font-bold tracking-tight">{appName} documentation</h1>
        <p className="mt-3 max-w-2xl text-lg text-fd-muted-foreground">
          Plan and ship projects on ERPNext: boards, tasks, modules and milestones, with two-way
          GitHub sync. Learn how to set it up and get work done.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/docs/$"
            params={{ _splat: 'admin/installation' }}
            className="inline-flex items-center gap-2 rounded-lg bg-fd-primary px-4 py-2 text-sm font-medium text-fd-primary-foreground"
          >
            Install Envision <ArrowRight className="size-4" />
          </Link>
          <Link
            to="/docs/$"
            params={{ _splat: '' }}
            className="inline-flex items-center rounded-lg border px-4 py-2 text-sm font-medium hover:bg-fd-accent"
          >
            Browse the docs
          </Link>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {entries.map(({ to, icon: Icon, title, body }) => (
            <Link
              key={to}
              to="/docs/$"
              params={{ _splat: to }}
              className="group rounded-xl border bg-fd-card p-5 transition-colors hover:bg-fd-accent"
            >
              <Icon className="mb-3 size-5 text-fd-primary" />
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-fd-muted-foreground">{body}</p>
            </Link>
          ))}
        </div>
      </div>
    </HomeLayout>
  );
}
