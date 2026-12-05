import { getRequest } from "@tanstack/react-start/server";
import { auth } from "../auth";
import { getDevSession, isDevAuthBypass } from "../devSession";

export async function requireSession() {
	if (isDevAuthBypass()) return getDevSession();
	const request = getRequest();
	if (!request) throw new Error("No request context");
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) throw new Error("Unauthorized");
	return session;
}
