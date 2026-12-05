import { db, schema } from "./db/client";

/**
 * Local-only auth bypass: with DEV_AUTH_BYPASS=1 outside production, act as the
 * first user in the database (keeps foreign keys valid on writes).
 */
export function isDevAuthBypass() {
	return process.env.NODE_ENV !== "production" && process.env.DEV_AUTH_BYPASS === "1";
}

export async function getDevSession() {
	const user = await db.select().from(schema.user).limit(1).get();
	if (!user) throw new Error("DEV_AUTH_BYPASS: no user in the database to impersonate");
	return { user, session: null };
}
