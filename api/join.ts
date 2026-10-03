import { eventByToken } from '../server/events.js'
import { endpoint } from '../server/http.js'
import { joinState } from '../server/photos.js'
import * as read from '../server/validate.js'

// Tokens travel in POST bodies (from the URL fragment), never in paths or logs.
export default endpoint('join', {
  async POST({ body }) {
    const input = await body()
    const event = await eventByToken('join_token', read.token(input.token))
    return joinState(event, read.uuid(input.guestId, 'guest id'))
  },
})
