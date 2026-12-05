import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { auth } from "./auth";
import { getDevSession, isDevAuthBypass } from "./devSession";

export const getServerSession = createServerFn({ method: "GET" }).handler(async () => {
	if (isDevAuthBypass()) return getDevSession();
	const request = getRequest();
	if (!request) return null;
	const session = await auth.api.getSession({ headers: request.headers });
	return session;
});
