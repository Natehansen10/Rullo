import { defineConfig } from 'vite'
import base from './vite.config'

/**
 * `npm run dev:mock`: the app with an in-memory stand-in for Supabase
 * (scripts/supabase-mock.js), to try sign-in and sync with no project. The
 * code 123456 signs in. Never used for a real build.
 */
export default defineConfig({
  ...base,
  resolve: { alias: { '@supabase/supabase-js': new URL('./scripts/supabase-mock.js', import.meta.url).pathname } },
})
