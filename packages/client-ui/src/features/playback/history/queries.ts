const historyKeys = {
	history: (scope: string, cursor: string) =>
		["history", scope, cursor] as const,
};

import { queryOptions } from "@tanstack/react-query";
import { boundedSignal } from "../../../shared/api/queries.js";
import { readRetryOptions } from "../../../shared/api/read-retry.js";
import * as api from "./api.js";

export const historyQuery = (scope: string, cursor: string) =>
	queryOptions({
		...readRetryOptions("history"),
		queryKey: historyKeys.history(scope, cursor),
		queryFn: ({ signal }) =>
			api.getHistory(cursor, { signal: boundedSignal(signal) }),
	});
