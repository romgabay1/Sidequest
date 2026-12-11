// The same calendar function as a Cloudflare Worker, if you'd rather host it there:
//   npm i ical.js && npx wrangler deploy workers/calendar-feed/worker.ts --name sidequest-calendar
import ICAL from "ical.js";
import { makeHandler } from "../../supabase/functions/calendar-feed/core";

const handler = makeHandler(ICAL, { origins: ["https://romgabay1.github.io"] });
export default { fetch: handler };
