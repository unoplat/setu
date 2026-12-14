import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { FileClock } from 'lucide-react';
import { appName, docsRoute, repoUrl } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <>
          <img src="/envision.svg" alt="" width={24} height={24} className="size-6 rounded-md" />
          <span className="font-semibold">{appName}</span>
        </>
      ),
    },
    githubUrl: repoUrl,
    links: [
      {
        icon: <FileClock />,
        text: 'Release notes',
        url: `${docsRoute}/release-notes`,
        active: 'url',
      },
    ],
  };
}
