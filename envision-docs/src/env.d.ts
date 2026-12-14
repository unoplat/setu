/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** public origin of the site, see `siteUrl` in src/lib/shared.ts */
  readonly SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
