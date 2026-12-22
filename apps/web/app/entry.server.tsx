import { renderToReadableStream } from "react-dom/server";
import { ServerRouter, type EntryContext } from "react-router";

/** The splat route answers every unknown path; `/404` is where the build prerenders it from. */
function isMissingPage(request: Request, routerContext: EntryContext): boolean {
  const matches = routerContext.staticHandlerContext.matches;
  return matches.some((match) => match.route.id === "routes/not-found") && !new URL(request.url).pathname.startsWith("/404");
}

/** Renders for the build's prerender (Node) and for `vite dev` (workerd): web streams run in both. */
export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
): Promise<Response> {
  let status = isMissingPage(request, routerContext) ? 404 : responseStatusCode;
  const body = await renderToReadableStream(<ServerRouter context={routerContext} url={request.url} />, {
    onError(error: unknown) {
      status = 500;
      console.error(error);
    },
  });
  await body.allReady;
  responseHeaders.set("Content-Type", "text/html; charset=utf-8");
  return new Response(body, { headers: responseHeaders, status });
}
