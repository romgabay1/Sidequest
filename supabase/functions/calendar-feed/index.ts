// Supabase Edge Function entry (Deno). Deploy with JWT verification off: the function holds no
// data, accepts calls only from the app's origin, and only fetches known calendar hosts.
import ICAL from "npm:ical.js@2.2.1";
import { makeHandler } from "./core.ts";

Deno.serve(makeHandler(ICAL, { origins: ["https://romgabay1.github.io"] }));
