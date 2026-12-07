import type { FastifyReply, FastifyRequest } from "fastify";

export async function withRequestSignal<T>(
	request: FastifyRequest,
	reply: FastifyReply,
	operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
	const controller = new AbortController();
	const abort = () => controller.abort();
	const closed = () => {
		if (!reply.raw.writableEnded) abort();
	};
	// IncomingMessage also emits "close" after reading a complete request body.
	request.raw.once("aborted", abort);
	reply.raw.once("close", closed);
	if (request.raw.aborted || reply.raw.destroyed) abort();
	try {
		return await operation(controller.signal);
	} finally {
		request.raw.off("aborted", abort);
		reply.raw.off("close", closed);
	}
}
