import { bearerToken } from '../server/auth.js'
import { env } from '../server/env.js'
import { endpoint, HttpError } from '../server/http.js'
import { runMaintenance } from '../server/maintenance.js'

// Vercel Cron calls this daily with `Authorization: Bearer $CRON_SECRET`.
export default endpoint('cron', {
  async GET({ request }) {
    const secret = env().cronSecret
    if (!secret || bearerToken(request) !== secret) throw new HttpError(401, 'unauthorized', 'Not allowed.')
    return runMaintenance()
  },
})
