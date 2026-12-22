import { SetMetadata } from '@nestjs/common';

export const SSR_CATALOG = 'ssr-catalog';

// Opt in only public reads that are used by server-rendered storefront pages.
export const SsrCatalog = () => SetMetadata(SSR_CATALOG, true);
