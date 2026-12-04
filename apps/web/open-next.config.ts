import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default defineCloudflareConfig({
  // To enable R2 incremental cache later, uncomment r2IncrementalCache and configure r2_buckets in wrangler.jsonc
});
