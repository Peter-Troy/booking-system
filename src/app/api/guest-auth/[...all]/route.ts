import { toNextJsHandler } from "better-auth/next-js";
import { guestAuth } from "@/lib/guest-auth";

export const { GET, POST } = toNextJsHandler(guestAuth);
