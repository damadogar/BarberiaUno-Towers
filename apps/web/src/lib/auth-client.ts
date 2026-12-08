"use client";

import { createAuthClient } from "better-auth/react";

/** Cliente de Better Auth para el navegador (mismo origen que la app). */
export const authClient = createAuthClient();

export const { signIn, signOut, useSession } = authClient;
