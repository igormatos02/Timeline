import { defineConfig } from 'vitest/config'

// Tests use fictitious data only and never reach Supabase or the network.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['{shared,server,src,mobile,admin}/**/*.test.{js,jsx}']
  }
})
