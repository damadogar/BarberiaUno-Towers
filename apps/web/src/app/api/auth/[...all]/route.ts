import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";

// Endpoint de Better Auth (login, logout, sesión, etc.) montado en /api/auth/*.
export const { GET, POST } = toNextJsHandler(auth);
